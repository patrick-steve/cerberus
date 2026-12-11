//! earned_lock: a token lock that releases a team's tokens in tranches, early, only
//! when an independent checker signs an EARNED verdict for that tranche, plus a
//! mandatory fallback date after which anything still locked goes to the recipient.
//!
//! No price, and no hash of price data, is ever stored or passed onchain. The signed
//! verdict carries only: which lock, which tranche, the outcome, a reason code, the
//! hash of the lock's rule, the recipient, the tranche amount and two timestamps.
//!
//! Signed verdict message (168 bytes, all integers little-endian):
//!   0   domain      [8]  "LKVRDv01"
//!   8   program_id  [32]
//!   40  lock        [32]
//!   72  seq         u32  must equal the lock's verdict counter (makes every verdict single-use)
//!   76  tranche     u8
//!   77  outcome     u8   0 = NOT_YET, 1 = EARNED, 2 = WITHHELD
//!   78  reason      u16  reason code (see checker docs)
//!   80  rule_hash   [32] sha256 of the lock's canonical rule JSON
//!   112 recipient   [32] wallet that receives released tokens
//!   144 amount      u64  tranche amount for EARNED, 0 otherwise
//!   152 window_end  i64  end of the window the checker judged
//!   160 expiry      i64  verdict is refused after this time
//!
//! The Ed25519 precompile check (instructions-sysvar introspection, offsets pinned to the
//! precompile's own data, signer pinned) is carried over from the tested verdict_vault.

use solana_program::{
    account_info::{next_account_info, AccountInfo},
    clock::Clock,
    entrypoint,
    entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction},
    msg,
    program::{invoke, invoke_signed},
    program_error::ProgramError,
    pubkey::Pubkey,
    rent::Rent,
    sysvar::{
        instructions::{load_current_index_checked, load_instruction_at_checked},
        Sysvar,
    },
};

entrypoint!(process_instruction);

const SYSTEM_ID: Pubkey = Pubkey::from_str_const("11111111111111111111111111111111");
const TOKEN_ID: Pubkey = Pubkey::from_str_const("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ED25519_ID: Pubkey = Pubkey::from_str_const("Ed25519SigVerify111111111111111111111111111");
const IX_SYSVAR_ID: Pubkey = Pubkey::from_str_const("Sysvar1nstructions1111111111111111111111111");

/// Checker key changes wait this long, so lock holders see a change coming.
pub const CHECKER_TIMELOCK_SECS: i64 = 48 * 3600;
pub const MAX_TRANCHES: usize = 8;

// ---- Config PDA ["config"] ----
const CONF_MAGIC: &[u8; 8] = b"LKCONF01";
pub const CONF_LEN: usize = 114;
// 0 magic | 8 bump | 9 admin | 41 checker | 73 pending | 105 pending_after i64 | 113 paused

// ---- Lock PDA ["lock", owner, mint, id u64] ----
const LOCK_MAGIC: &[u8; 8] = b"LKLOCK01";
pub const LOCK_LEN: usize = 272;
// 0 magic | 8 bump | 9 owner | 41 recipient | 73 mint | 105 vault_token | 137 id u64
// 145 total u64 | 153 rule_hash | 185 fallback_ts i64 | 193 created_ts i64 | 201 n u8
// 202 released_mask u8 | 203 verdict_seq u32 | 207 amounts [u64; 8] | 271 fallback_done u8

// ---- Verdict record PDA ["verdict", lock, seq u32] (the public record) ----
const REC_MAGIC: &[u8; 8] = b"LKVREC01";
pub const REC_LEN: usize = 176;
// 0 magic | 8 lock | 40 seq u32 | 44 tranche | 45 outcome | 46 reason u16 | 48 window_end i64
// 56 expiry i64 | 64 amount u64 | 72 recorded_ts i64 | 80 submitter | 112 signature [64]

const DOMAIN: &[u8; 8] = b"LKVRDv01";
pub const MSG_LEN: usize = 168;

pub const OUTCOME_NOT_YET: u8 = 0;
pub const OUTCOME_EARNED: u8 = 1;
pub const OUTCOME_WITHHELD: u8 = 2;

fn fail(code: u32, why: &str) -> ProgramError {
    msg!("REJECT {}: {}", code, why);
    ProgramError::Custom(code)
}

fn pk(d: &[u8], at: usize) -> Pubkey {
    Pubkey::new_from_array(d[at..at + 32].try_into().unwrap())
}
fn u64_at(d: &[u8], at: usize) -> u64 {
    u64::from_le_bytes(d[at..at + 8].try_into().unwrap())
}
fn i64_at(d: &[u8], at: usize) -> i64 {
    i64::from_le_bytes(d[at..at + 8].try_into().unwrap())
}
fn u32_at(d: &[u8], at: usize) -> u32 {
    u32::from_le_bytes(d[at..at + 4].try_into().unwrap())
}
fn u16_at(d: &[u8], at: usize) -> u16 {
    u16::from_le_bytes(d[at..at + 2].try_into().unwrap())
}

fn create_pda<'a>(
    payer: &AccountInfo<'a>,
    new: &AccountInfo<'a>,
    space: usize,
    owner: &Pubkey,
    seeds: &[&[u8]],
) -> ProgramResult {
    if new.lamports() > 0 {
        return Err(fail(20, "account already exists"));
    }
    let lamports = Rent::get()?.minimum_balance(space);
    let mut data = Vec::with_capacity(52);
    data.extend_from_slice(&0u32.to_le_bytes());
    data.extend_from_slice(&lamports.to_le_bytes());
    data.extend_from_slice(&(space as u64).to_le_bytes());
    data.extend_from_slice(owner.as_ref());
    let ix = Instruction {
        program_id: SYSTEM_ID,
        accounts: vec![AccountMeta::new(*payer.key, true), AccountMeta::new(*new.key, true)],
        data,
    };
    invoke_signed(&ix, &[payer.clone(), new.clone()], &[seeds])
}

fn token_transfer<'a>(
    token_program: &AccountInfo<'a>,
    from: &AccountInfo<'a>,
    to: &AccountInfo<'a>,
    authority: &AccountInfo<'a>,
    amount: u64,
    seeds: Option<&[&[u8]]>,
) -> ProgramResult {
    let mut data = vec![3u8];
    data.extend_from_slice(&amount.to_le_bytes());
    let ix = Instruction {
        program_id: TOKEN_ID,
        accounts: vec![
            AccountMeta::new(*from.key, false),
            AccountMeta::new(*to.key, false),
            AccountMeta::new_readonly(*authority.key, true),
        ],
        data,
    };
    let infos = [from.clone(), to.clone(), authority.clone(), token_program.clone()];
    match seeds {
        Some(s) => invoke_signed(&ix, &infos, &[s]),
        None => invoke(&ix, &infos),
    }
}

/// Classic SPL token account checks. Returns its amount.
fn check_token_account(acc: &AccountInfo, mint: &Pubkey, owner: &Pubkey, what: &str) -> Result<u64, ProgramError> {
    if *acc.owner != TOKEN_ID {
        return Err(fail(30, what));
    }
    let d = acc.try_borrow_data()?;
    if d.len() != 165 || &d[0..32] != mint.as_ref() || &d[32..64] != owner.as_ref() {
        return Err(fail(30, what));
    }
    Ok(u64_at(&d, 64))
}

pub fn process_instruction(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let (tag, rest) = data.split_first().ok_or(ProgramError::InvalidInstructionData)?;
    match tag {
        0 => init_config(program_id, accounts, rest),
        1 => propose_checker(program_id, accounts, rest),
        2 => apply_checker(program_id, accounts),
        3 => cancel_checker(program_id, accounts),
        4 => set_paused(program_id, accounts, rest),
        5 => create_lock(program_id, accounts, rest),
        6 => record_verdict(program_id, accounts),
        7 => release_fallback(program_id, accounts),
        8 => close_lock(program_id, accounts),
        _ => Err(ProgramError::InvalidInstructionData),
    }
}

// ------------------------------------------------------------------ config

fn config_pda(program_id: &Pubkey) -> (Pubkey, u8) {
    Pubkey::find_program_address(&[b"config"], program_id)
}

/// accounts: [admin (s,w), config (w), system]; data: checker pubkey [32]
fn init_config(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let admin = next_account_info(it)?;
    let config = next_account_info(it)?;
    let _system = next_account_info(it)?;
    if !admin.is_signer || data.len() != 32 {
        return Err(ProgramError::InvalidArgument);
    }
    let (pda, bump) = config_pda(program_id);
    if pda != *config.key {
        return Err(fail(11, "config address is not the expected PDA"));
    }
    create_pda(admin, config, CONF_LEN, program_id, &[b"config", &[bump]])?;
    let mut d = config.try_borrow_mut_data()?;
    d[0..8].copy_from_slice(CONF_MAGIC);
    d[8] = bump;
    d[9..41].copy_from_slice(admin.key.as_ref());
    d[41..73].copy_from_slice(data);
    msg!("config initialised; checker pinned");
    Ok(())
}

fn load_config_mut<'a, 'b>(program_id: &Pubkey, config: &'a AccountInfo<'b>) -> Result<std::cell::RefMut<'a, &'b mut [u8]>, ProgramError> {
    if config.owner != program_id || *config.key != config_pda(program_id).0 {
        return Err(fail(11, "bad config account"));
    }
    let d = config.try_borrow_mut_data()?;
    if d.len() != CONF_LEN || &d[0..8] != CONF_MAGIC {
        return Err(fail(11, "bad config data"));
    }
    Ok(d)
}

fn admin_and_config<'a, 'b>(
    program_id: &Pubkey,
    accounts: &'a [AccountInfo<'b>],
) -> Result<(&'a AccountInfo<'b>, &'a AccountInfo<'b>), ProgramError> {
    let it = &mut accounts.iter();
    let admin = next_account_info(it)?;
    let config = next_account_info(it)?;
    {
        let d = load_config_mut(program_id, config)?;
        if !admin.is_signer || pk(&d, 9) != *admin.key {
            return Err(fail(14, "admin signature required"));
        }
    }
    Ok((admin, config))
}

/// accounts: [admin (s), config (w)]; data: new checker [32]
fn propose_checker(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    if data.len() != 32 {
        return Err(ProgramError::InvalidArgument);
    }
    let (_, config) = admin_and_config(program_id, accounts)?;
    let mut d = load_config_mut(program_id, config)?;
    let after = Clock::get()?.unix_timestamp + CHECKER_TIMELOCK_SECS;
    d[73..105].copy_from_slice(data);
    d[105..113].copy_from_slice(&after.to_le_bytes());
    msg!("checker change proposed; applies after {}", after);
    Ok(())
}

/// accounts: [config (w)]; anyone may apply once the timelock has passed.
fn apply_checker(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let config = next_account_info(&mut accounts.iter())?;
    let mut d = load_config_mut(program_id, config)?;
    let after = i64_at(&d, 105);
    if d[73..105].iter().all(|b| *b == 0) {
        return Err(fail(15, "no pending checker"));
    }
    if Clock::get()?.unix_timestamp < after {
        return Err(fail(16, "checker timelock has not passed"));
    }
    let pending: [u8; 32] = d[73..105].try_into().unwrap();
    d[41..73].copy_from_slice(&pending);
    d[73..113].fill(0);
    msg!("checker changed");
    Ok(())
}

/// accounts: [admin (s), config (w)]
fn cancel_checker(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let (_, config) = admin_and_config(program_id, accounts)?;
    let mut d = load_config_mut(program_id, config)?;
    d[73..113].fill(0);
    msg!("pending checker change cancelled");
    Ok(())
}

/// accounts: [admin (s), config (w)]; data: [paused u8]. Pausing blocks EARNED releases only;
/// it can never block the fallback date.
fn set_paused(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    if data.len() != 1 || data[0] > 1 {
        return Err(ProgramError::InvalidArgument);
    }
    let (_, config) = admin_and_config(program_id, accounts)?;
    let mut d = load_config_mut(program_id, config)?;
    d[113] = data[0];
    Ok(())
}

// ------------------------------------------------------------------ locks

fn load_lock(program_id: &Pubkey, lock: &AccountInfo) -> Result<(), ProgramError> {
    if lock.owner != program_id {
        return Err(fail(21, "lock not owned by this program"));
    }
    let d = lock.try_borrow_data()?;
    if d.len() != LOCK_LEN || &d[0..8] != LOCK_MAGIC {
        return Err(fail(21, "bad lock data"));
    }
    Ok(())
}

/// accounts: [owner (s,w), lock (w), mint, vault_token (w), owner_token (w), token_program, system]
/// data: id u64 | recipient [32] | rule_hash [32] | fallback_ts i64 | n u8 | amounts u64 * n
fn create_lock(program_id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let it = &mut accounts.iter();
    let owner = next_account_info(it)?;
    let lock = next_account_info(it)?;
    let mint = next_account_info(it)?;
    let vault_token = next_account_info(it)?;
    let owner_token = next_account_info(it)?;
    let token_program = next_account_info(it)?;
    let _system = next_account_info(it)?;
    if !owner.is_signer {
        return Err(fail(14, "owner signature required"));
    }
    if *token_program.key != TOKEN_ID || *mint.owner != TOKEN_ID {
        return Err(fail(30, "only classic SPL tokens are supported"));
    }
    if data.len() < 81 {
        return Err(ProgramError::InvalidInstructionData);
    }
    let id = &data[0..8];
    let recipient = &data[8..40];
    let rule_hash = &data[40..72];
    let fallback_ts = i64_at(data, 72);
    let n = data[80] as usize;
    if n == 0 || n > MAX_TRANCHES || data.len() != 81 + 8 * n {
        return Err(fail(22, "1 to 8 tranches required"));
    }
    let now = Clock::get()?.unix_timestamp;
    if fallback_ts <= now {
        return Err(fail(23, "fallback date must be in the future"));
    }
    let mut total: u64 = 0;
    for i in 0..n {
        let a = u64_at(data, 81 + 8 * i);
        if a == 0 {
            return Err(fail(22, "tranche amount must be positive"));
        }
        total = total.checked_add(a).ok_or_else(|| fail(22, "total overflows"))?;
    }

    let (pda, bump) = Pubkey::find_program_address(&[b"lock", owner.key.as_ref(), mint.key.as_ref(), id], program_id);
    if pda != *lock.key {
        return Err(fail(11, "lock address is not the expected PDA"));
    }
    // The vault must be a fresh token account of this mint owned by the lock PDA,
    // with no delegate and no close authority (only this program can ever sign for it).
    let held = check_token_account(vault_token, mint.key, lock.key, "vault token account must belong to the lock")?;
    {
        let td = vault_token.try_borrow_data()?;
        if td[72..76] != [0, 0, 0, 0] || td[129..133] != [0, 0, 0, 0] {
            return Err(fail(30, "vault token account has a delegate or close authority"));
        }
    }
    if held != 0 {
        return Err(fail(30, "vault token account must start empty"));
    }
    create_pda(owner, lock, LOCK_LEN, program_id, &[b"lock", owner.key.as_ref(), mint.key.as_ref(), id, &[bump]])?;
    {
        let mut d = lock.try_borrow_mut_data()?;
        d[0..8].copy_from_slice(LOCK_MAGIC);
        d[8] = bump;
        d[9..41].copy_from_slice(owner.key.as_ref());
        d[41..73].copy_from_slice(recipient);
        d[73..105].copy_from_slice(mint.key.as_ref());
        d[105..137].copy_from_slice(vault_token.key.as_ref());
        d[137..145].copy_from_slice(id);
        d[145..153].copy_from_slice(&total.to_le_bytes());
        d[153..185].copy_from_slice(rule_hash);
        d[185..193].copy_from_slice(&fallback_ts.to_le_bytes());
        d[193..201].copy_from_slice(&now.to_le_bytes());
        d[201] = n as u8;
        d[202] = 0;
        d[203..207].copy_from_slice(&0u32.to_le_bytes());
        d[207..207 + 8 * n].copy_from_slice(&data[81..81 + 8 * n]);
        d[271] = 0;
    }
    // Deposit: the owner moves the whole locked amount into the vault in this same instruction.
    token_transfer(token_program, owner_token, vault_token, owner, total, None)?;
    msg!("LOCKED {} base units in {} tranches; fallback {}", total, n, fallback_ts);
    Ok(())
}

fn rd_u16(d: &[u8], at: usize) -> Result<usize, ProgramError> {
    d.get(at..at + 2)
        .map(|b| u16::from_le_bytes([b[0], b[1]]) as usize)
        .ok_or_else(|| fail(2, "ed25519 ix too short"))
}

/// Returns the 168-byte verdict message and its 64-byte signature, after checking that the
/// previous instruction is the Ed25519 precompile verifying exactly one signature by `signer`
/// over a message held inside that same instruction.
fn verified_message(ix_sysvar: &AccountInfo, signer: &[u8]) -> Result<([u8; MSG_LEN], [u8; 64]), ProgramError> {
    if *ix_sysvar.key != IX_SYSVAR_ID {
        return Err(fail(1, "not the instructions sysvar"));
    }
    let cur = load_current_index_checked(ix_sysvar)? as usize;
    if cur == 0 {
        return Err(fail(1, "no ed25519 instruction before the verdict"));
    }
    let ed = load_instruction_at_checked(cur - 1, ix_sysvar)?;
    if ed.program_id != ED25519_ID {
        return Err(fail(1, "previous instruction is not the Ed25519 precompile"));
    }
    let e = &ed.data;
    if e.len() < 16 || e[0] != 1 {
        return Err(fail(2, "expected exactly one signature"));
    }
    let sig_off = rd_u16(e, 2)?;
    let sig_ix = rd_u16(e, 4)?;
    let pk_off = rd_u16(e, 6)?;
    let pk_ix = rd_u16(e, 8)?;
    let msg_off = rd_u16(e, 10)?;
    let msg_size = rd_u16(e, 12)?;
    let msg_ix = rd_u16(e, 14)?;
    if sig_ix != 0xFFFF || pk_ix != 0xFFFF || msg_ix != 0xFFFF {
        return Err(fail(2, "ed25519 offsets must reference its own instruction"));
    }
    let key = e.get(pk_off..pk_off + 32).ok_or_else(|| fail(2, "pubkey out of range"))?;
    if key != signer {
        return Err(fail(3, "verdict not signed by the pinned checker"));
    }
    if msg_size != MSG_LEN {
        return Err(fail(4, "verdict message has wrong length"));
    }
    let m = e.get(msg_off..msg_off + MSG_LEN).ok_or_else(|| fail(4, "message out of range"))?;
    let s = e.get(sig_off..sig_off + 64).ok_or_else(|| fail(2, "signature out of range"))?;
    Ok((m.try_into().unwrap(), s.try_into().unwrap()))
}

/// accounts: [submitter (s,w), config, lock (w), verdict_record (w), vault_token (w),
///            recipient_token (w), instructions_sysvar, token_program, system]
/// Anyone may submit: what matters is the checker's signature. NOT_YET and WITHHELD
/// write a public record and move nothing; EARNED also releases exactly that tranche.
fn record_verdict(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let it = &mut accounts.iter();
    let submitter = next_account_info(it)?;
    let config = next_account_info(it)?;
    let lock = next_account_info(it)?;
    let record = next_account_info(it)?;
    let vault_token = next_account_info(it)?;
    let recipient_token = next_account_info(it)?;
    let ix_sysvar = next_account_info(it)?;
    let token_program = next_account_info(it)?;
    let _system = next_account_info(it)?;
    if !submitter.is_signer {
        return Err(fail(14, "submitter must sign"));
    }

    let (checker, paused) = {
        let d = load_config_mut(program_id, config)?;
        (<[u8; 32]>::try_from(&d[41..73]).unwrap(), d[113] == 1)
    };
    let (m, sig) = verified_message(ix_sysvar, &checker)?;

    load_lock(program_id, lock)?;
    let (bump, owner, recipient, mint, vault_key, id, rule_hash, n, mask, seq, fallback_done, amounts) = {
        let d = lock.try_borrow_data()?;
        let mut amounts = [0u64; MAX_TRANCHES];
        for (i, a) in amounts.iter_mut().enumerate() {
            *a = u64_at(&d, 207 + 8 * i);
        }
        (
            d[8],
            pk(&d, 9),
            pk(&d, 41),
            pk(&d, 73),
            pk(&d, 105),
            <[u8; 8]>::try_from(&d[137..145]).unwrap(),
            <[u8; 32]>::try_from(&d[153..185]).unwrap(),
            d[201] as usize,
            d[202],
            u32_at(&d, 203),
            d[271] == 1,
            amounts,
        )
    };

    // Bind the signed verdict to this program, this lock, this rule and this recipient.
    if &m[0..8] != DOMAIN {
        return Err(fail(4, "wrong domain"));
    }
    if &m[8..40] != program_id.as_ref() {
        return Err(fail(5, "verdict is for another program"));
    }
    if &m[40..72] != lock.key.as_ref() {
        return Err(fail(6, "verdict is for another lock"));
    }
    let v_seq = u32_at(&m, 72);
    if v_seq != seq {
        return Err(fail(10, "verdict sequence mismatch (replayed or stale verdict)"));
    }
    let tranche = m[76] as usize;
    let outcome = m[77];
    let reason = u16_at(&m, 78);
    if m[80..112] != rule_hash {
        return Err(fail(7, "verdict is for a different rule"));
    }
    if &m[112..144] != recipient.as_ref() {
        return Err(fail(8, "verdict is for another recipient"));
    }
    let amount = u64_at(&m, 144);
    let window_end = i64_at(&m, 152);
    let expiry = i64_at(&m, 160);
    let now = Clock::get()?.unix_timestamp;
    if now > expiry {
        return Err(fail(9, "verdict expired"));
    }
    if tranche >= n {
        return Err(fail(24, "no such tranche"));
    }
    if fallback_done || mask & (1u8 << tranche) != 0 {
        return Err(fail(25, "tranche already released"));
    }
    if outcome > OUTCOME_WITHHELD {
        return Err(fail(26, "unknown outcome"));
    }
    if outcome != OUTCOME_EARNED && amount != 0 {
        return Err(fail(27, "a non-EARNED verdict must carry amount 0"));
    }
    if outcome == OUTCOME_EARNED {
        if paused {
            return Err(fail(17, "releases are paused (the fallback date still applies)"));
        }
        if amount != amounts[tranche] {
            return Err(fail(27, "amount does not match the tranche"));
        }
        if *vault_token.key != vault_key || *token_program.key != TOKEN_ID {
            return Err(fail(30, "wrong vault token account or token program"));
        }
        check_token_account(recipient_token, &mint, &recipient, "recipient token account must belong to the recipient")?;
    }

    // Write the public record (PDA by sequence number, so it can never be written twice).
    let seq_le = seq.to_le_bytes();
    let (rec_pda, rbump) = Pubkey::find_program_address(&[b"verdict", lock.key.as_ref(), &seq_le], program_id);
    if rec_pda != *record.key {
        return Err(fail(10, "verdict record address mismatch"));
    }
    create_pda(submitter, record, REC_LEN, program_id, &[b"verdict", lock.key.as_ref(), &seq_le, &[rbump]])?;
    {
        let mut r = record.try_borrow_mut_data()?;
        r[0..8].copy_from_slice(REC_MAGIC);
        r[8..40].copy_from_slice(lock.key.as_ref());
        r[40..44].copy_from_slice(&seq_le);
        r[44] = tranche as u8;
        r[45] = outcome;
        r[46..48].copy_from_slice(&reason.to_le_bytes());
        r[48..56].copy_from_slice(&window_end.to_le_bytes());
        r[56..64].copy_from_slice(&expiry.to_le_bytes());
        r[64..72].copy_from_slice(&amount.to_le_bytes());
        r[72..80].copy_from_slice(&now.to_le_bytes());
        r[80..112].copy_from_slice(submitter.key.as_ref());
        r[112..176].copy_from_slice(&sig);
    }
    {
        let mut d = lock.try_borrow_mut_data()?;
        d[203..207].copy_from_slice(&(seq.checked_add(1).ok_or(ProgramError::ArithmeticOverflow)?).to_le_bytes());
    }

    if outcome != OUTCOME_EARNED {
        msg!("VERDICT seq {} tranche {} outcome {} reason {}: recorded, nothing moved", seq, tranche, outcome, reason);
        return Ok(());
    }
    {
        let mut d = lock.try_borrow_mut_data()?;
        d[202] = mask | (1u8 << tranche);
    }
    token_transfer(
        token_program,
        vault_token,
        recipient_token,
        lock,
        amount,
        Some(&[b"lock", owner.as_ref(), mint.as_ref(), &id, &[bump]]),
    )?;
    msg!("VERDICT seq {} tranche {} EARNED reason {}: RELEASED {} base units", seq, tranche, reason, amount);
    Ok(())
}

/// accounts: [caller (s), lock (w), vault_token (w), recipient_token (w), token_program]
/// Anyone may call after the fallback date: everything still in the vault goes to the recipient.
fn release_fallback(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let it = &mut accounts.iter();
    let _caller = next_account_info(it)?;
    let lock = next_account_info(it)?;
    let vault_token = next_account_info(it)?;
    let recipient_token = next_account_info(it)?;
    let token_program = next_account_info(it)?;
    load_lock(program_id, lock)?;
    let (bump, owner, recipient, mint, vault_key, id, fallback_ts, done) = {
        let d = lock.try_borrow_data()?;
        (
            d[8],
            pk(&d, 9),
            pk(&d, 41),
            pk(&d, 73),
            pk(&d, 105),
            <[u8; 8]>::try_from(&d[137..145]).unwrap(),
            i64_at(&d, 185),
            d[271] == 1,
        )
    };
    if done {
        return Err(fail(25, "fallback already released"));
    }
    if Clock::get()?.unix_timestamp < fallback_ts {
        return Err(fail(28, "fallback date has not arrived"));
    }
    if *vault_token.key != vault_key || *token_program.key != TOKEN_ID {
        return Err(fail(30, "wrong vault or token program"));
    }
    let left = check_token_account(vault_token, &mint, lock.key, "bad vault")?;
    check_token_account(recipient_token, &mint, &recipient, "recipient token account must belong to the recipient")?;
    {
        let mut d = lock.try_borrow_mut_data()?;
        d[202] = 0xFF;
        d[271] = 1;
    }
    if left > 0 {
        token_transfer(
            token_program,
            vault_token,
            recipient_token,
            lock,
            left,
            Some(&[b"lock", owner.as_ref(), mint.as_ref(), &id, &[bump]]),
        )?;
    }
    msg!("FALLBACK released {} base units", left);
    Ok(())
}

/// accounts: [owner (s,w), lock (w), vault_token (w), token_program]
/// After everything is released and the vault is empty, the owner reclaims rent.
/// Verdict records are kept: they are the public history.
fn close_lock(program_id: &Pubkey, accounts: &[AccountInfo]) -> ProgramResult {
    let it = &mut accounts.iter();
    let owner = next_account_info(it)?;
    let lock = next_account_info(it)?;
    let vault_token = next_account_info(it)?;
    let token_program = next_account_info(it)?;
    load_lock(program_id, lock)?;
    let (bump, lock_owner, mint, vault_key, id, n, mask, done) = {
        let d = lock.try_borrow_data()?;
        (
            d[8],
            pk(&d, 9),
            pk(&d, 73),
            pk(&d, 105),
            <[u8; 8]>::try_from(&d[137..145]).unwrap(),
            d[201] as usize,
            d[202],
            d[271] == 1,
        )
    };
    if !owner.is_signer || *owner.key != lock_owner {
        return Err(fail(14, "owner signature required"));
    }
    let all = ((1u16 << n) - 1) as u8;
    if !(done || mask & all == all) {
        return Err(fail(29, "lock still holds unreleased tranches"));
    }
    if *vault_token.key != vault_key || *token_program.key != TOKEN_ID {
        return Err(fail(30, "wrong vault or token program"));
    }
    if check_token_account(vault_token, &mint, lock.key, "bad vault")? != 0 {
        return Err(fail(29, "vault is not empty"));
    }
    let ix = Instruction {
        program_id: TOKEN_ID,
        accounts: vec![
            AccountMeta::new(*vault_token.key, false),
            AccountMeta::new(*owner.key, false),
            AccountMeta::new_readonly(*lock.key, true),
        ],
        data: vec![9u8],
    };
    invoke_signed(
        &ix,
        &[vault_token.clone(), owner.clone(), lock.clone(), token_program.clone()],
        &[&[b"lock", lock_owner.as_ref(), mint.as_ref(), &id, &[bump]]],
    )?;
    let lamports = lock.lamports();
    **owner.try_borrow_mut_lamports()? += lamports;
    **lock.try_borrow_mut_lamports()? = 0;
    lock.try_borrow_mut_data()?.fill(0);
    msg!("lock closed");
    Ok(())
}
