use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, MintTo, Token, TokenAccount, Transfer};

declare_id!("Bg9ft6e39EqEZ8xz1fizuUZx8tFdm7UDtrTKc7YDUVGa");

pub const FAUCET_AMOUNT: u64 = 100_000_000;
pub const REFUND_TIMEOUT_SECS: i64 = 900;
pub const MAX_PACK_NAME_LEN: usize = 32;

#[program]
pub mod workspace {
    use super::*;

    // resolver: Pubkey, Wallet allowed to resolve rips, 9PJ8I...3555
    pub fn initialize_config(ctx: Context<InitializeConfig>, resolver: Pubkey) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.bump = ctx.bumps.config;
        config.authority = ctx.accounts.authority.key();
        config.is_active = true;
        config.is_paused = false;
        config.version = 1;
        config.resolver = resolver;
        config.usdc_mint = ctx.accounts.usdc_mint.key();
        config.rip_count = 0;
        config.bet_count = 0;
        config.volume = 0;
        config.unique_bettors = 0;
        Ok(())
    }

    pub fn set_resolver(ctx: Context<SetResolver>, new_resolver: Pubkey) -> Result<()> {
        ctx.accounts.config.resolver = new_resolver;
        Ok(())
    }

    pub fn faucet(ctx: Context<Faucet>) -> Result<()> {
        let authority_key = ctx.accounts.config.authority;
        let bump_arr = [ctx.accounts.config.bump];
        let seeds: &[&[u8]] = &[b"config", authority_key.as_ref(), &bump_arr];
        let signer_seeds = &[seeds];

        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                MintTo {
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to: ctx.accounts.user_ata.to_account_info(),
                    authority: ctx.accounts.config.to_account_info(),
                },
                signer_seeds,
            ),
            FAUCET_AMOUNT,
        )?;
        Ok(())
    }

    pub fn create_rip(
        ctx: Context<CreateRip>,
        pack_name: String,
        pack_price: u64,
        chase_threshold: u64,
    ) -> Result<()> {
        require!(pack_name.len() <= MAX_PACK_NAME_LEN, ErrorCode::NameTooLong);
        require!(pack_price > 0, ErrorCode::InvalidAmount);
        require!(chase_threshold >= pack_price, ErrorCode::InvalidThreshold);

        let now = Clock::get()?.unix_timestamp;
        let rip_key = ctx.accounts.rip.key();
        let hit_key = ctx.accounts.hit_brick_market.key();
        let chase_key = ctx.accounts.chase_market.key();
        let ripper_key = ctx.accounts.ripper.key();
        let id = ctx.accounts.config.rip_count;
        let resolver = ctx.accounts.config.resolver;
        let new_count = id.checked_add(1).ok_or(ErrorCode::MathOverflow)?;

        let rip = &mut ctx.accounts.rip;
        rip.id = id;
        rip.ripper = ripper_key;
        rip.pack_name = pack_name.clone();
        rip.pack_price = pack_price;
        rip.chase_threshold = chase_threshold;
        rip.status = RipStatus::Open;
        rip.created_at = now;
        rip.lock_slot = 0;
        rip.locked_at = 0;
        rip.resolver = resolver;
        rip.pulled_value = 0;
        rip.rip_signature = [0u8; 64];
        rip.refund_mode = false;
        rip.hit_brick_market = hit_key;
        rip.chase_market = chase_key;
        rip.bump = ctx.bumps.rip;

        let hit = &mut ctx.accounts.hit_brick_market;
        hit.rip = rip_key;
        hit.kind = MarketKind::HitBrick;
        hit.total_a = 0;
        hit.total_b = 0;
        hit.outcome = Outcome::None;
        hit.bump = ctx.bumps.hit_brick_market;

        let chase = &mut ctx.accounts.chase_market;
        chase.rip = rip_key;
        chase.kind = MarketKind::Chase;
        chase.total_a = 0;
        chase.total_b = 0;
        chase.outcome = Outcome::None;
        chase.bump = ctx.bumps.chase_market;

        ctx.accounts.config.rip_count = new_count;

        emit!(RipCreated {
            rip: rip_key,
            id,
            ripper: ripper_key,
            pack_name,
            pack_price,
            chase_threshold,
            hit_brick_market: hit_key,
            chase_market: chase_key,
            ts: now,
        });
        Ok(())
    }

    pub fn place_bet(ctx: Context<PlaceBet>, side: u8, amount: u64) -> Result<()> {
        require!(side <= 1, ErrorCode::InvalidSide);
        require!(amount > 0, ErrorCode::InvalidAmount);
        require!(
            ctx.accounts.rip.status == RipStatus::Open,
            ErrorCode::RipNotOpen
        );

        let clock = Clock::get()?;
        let bettor_key = ctx.accounts.bettor.key();
        let market_key = ctx.accounts.market.key();
        let rip_key = ctx.accounts.rip.key();
        let kind = ctx.accounts.market.kind as u8;

        let (total_a, total_b) = if side == 0 {
            (
                ctx.accounts
                    .market
                    .total_a
                    .checked_add(amount)
                    .ok_or(ErrorCode::MathOverflow)?,
                ctx.accounts.market.total_b,
            )
        } else {
            (
                ctx.accounts.market.total_a,
                ctx.accounts
                    .market
                    .total_b
                    .checked_add(amount)
                    .ok_or(ErrorCode::MathOverflow)?,
            )
        };
        let bet_amount = ctx
            .accounts
            .bet
            .amount
            .checked_add(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        let bet_count = ctx
            .accounts
            .config
            .bet_count
            .checked_add(1)
            .ok_or(ErrorCode::MathOverflow)?;
        let volume = ctx
            .accounts
            .config
            .volume
            .checked_add(amount)
            .ok_or(ErrorCode::MathOverflow)?;
        let user_bets = ctx
            .accounts
            .user_stats
            .bets
            .checked_add(1)
            .ok_or(ErrorCode::MathOverflow)?;
        let first_bet = ctx.accounts.user_stats.user == Pubkey::default();
        let unique_bettors = if first_bet {
            ctx.accounts
                .config
                .unique_bettors
                .checked_add(1)
                .ok_or(ErrorCode::MathOverflow)?
        } else {
            ctx.accounts.config.unique_bettors
        };

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                Transfer {
                    from: ctx.accounts.bettor_ata.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.bettor.to_account_info(),
                },
            ),
            amount,
        )?;

        let market = &mut ctx.accounts.market;
        market.total_a = total_a;
        market.total_b = total_b;

        let bet = &mut ctx.accounts.bet;
        if bet.user == Pubkey::default() {
            bet.user = bettor_key;
            bet.market = market_key;
            bet.side = side;
            bet.claimed = false;
            bet.bump = ctx.bumps.bet;
        }
        bet.amount = bet_amount;

        let stats = &mut ctx.accounts.user_stats;
        if first_bet {
            stats.user = bettor_key;
            stats.bump = ctx.bumps.user_stats;
        }
        stats.bets = user_bets;

        let config = &mut ctx.accounts.config;
        config.bet_count = bet_count;
        config.volume = volume;
        config.unique_bettors = unique_bettors;

        emit!(BetPlaced {
            rip: rip_key,
            market: market_key,
            kind,
            user: bettor_key,
            side,
            amount,
            total_a,
            total_b,
            slot: clock.slot,
            ts: clock.unix_timestamp,
        });
        Ok(())
    }

    pub fn lock_rip(ctx: Context<LockRip>) -> Result<()> {
        require!(
            ctx.accounts.rip.status == RipStatus::Open,
            ErrorCode::RipNotOpen
        );
        let clock = Clock::get()?;
        let ripper_key = ctx.accounts.ripper.key();
        let rip_key = ctx.accounts.rip.key();

        let rip = &mut ctx.accounts.rip;
        rip.status = RipStatus::Locked;
        rip.lock_slot = clock.slot;
        rip.locked_at = clock.unix_timestamp;

        emit!(RipLocked {
            rip: rip_key,
            ripper: ripper_key,
            lock_slot: clock.slot,
            ts: clock.unix_timestamp,
        });
        Ok(())
    }

    pub fn resolve_rip(
        ctx: Context<ResolveRip>,
        pulled_value: u64,
        rip_signature: [u8; 64],
    ) -> Result<()> {
        require!(
            ctx.accounts.rip.status == RipStatus::Locked,
            ErrorCode::RipNotLocked
        );
        require!(!ctx.accounts.rip.refund_mode, ErrorCode::RefundMode);

        let now = Clock::get()?.unix_timestamp;
        let rip_key = ctx.accounts.rip.key();
        let hit = pulled_value > ctx.accounts.rip.pack_price;
        let chase = pulled_value >= ctx.accounts.rip.chase_threshold;

        let rip = &mut ctx.accounts.rip;
        rip.pulled_value = pulled_value;
        rip.rip_signature = rip_signature;
        rip.status = RipStatus::Resolved;

        ctx.accounts.hit_brick_market.outcome = if hit { Outcome::A } else { Outcome::B };
        ctx.accounts.chase_market.outcome = if chase { Outcome::A } else { Outcome::B };

        emit!(RipResolved {
            rip: rip_key,
            pulled_value,
            rip_signature,
            hit,
            chase,
            ts: now,
        });
        Ok(())
    }

    pub fn trigger_refund(ctx: Context<TriggerRefund>) -> Result<()> {
        require!(
            ctx.accounts.rip.status == RipStatus::Locked,
            ErrorCode::RipNotLocked
        );
        let now = Clock::get()?.unix_timestamp;
        let deadline = ctx
            .accounts
            .rip
            .locked_at
            .checked_add(REFUND_TIMEOUT_SECS)
            .ok_or(ErrorCode::MathOverflow)?;
        require!(now >= deadline, ErrorCode::TimeoutNotReached);

        let rip_key = ctx.accounts.rip.key();
        let rip = &mut ctx.accounts.rip;
        rip.refund_mode = true;
        rip.status = RipStatus::Resolved;

        emit!(RefundTriggered {
            rip: rip_key,
            ts: now,
        });
        Ok(())
    }

    pub fn claim(ctx: Context<Claim>) -> Result<()> {
        require!(
            ctx.accounts.rip.status == RipStatus::Resolved,
            ErrorCode::NotResolved
        );
        require!(!ctx.accounts.bet.claimed, ErrorCode::AlreadyClaimed);

        let now = Clock::get()?.unix_timestamp;
        let rip_key = ctx.accounts.rip.key();
        let market_key = ctx.accounts.market.key();
        let user_key = ctx.accounts.user.key();
        let kind_arr = [ctx.accounts.market.kind as u8];
        let bump_arr = [ctx.accounts.market.bump];
        let total_a = ctx.accounts.market.total_a;
        let total_b = ctx.accounts.market.total_b;
        let outcome = ctx.accounts.market.outcome;
        let side = ctx.accounts.bet.side;
        let stake = ctx.accounts.bet.amount;

        let refund = ctx.accounts.rip.refund_mode || total_a == 0 || total_b == 0;
        let payout = if refund {
            stake
        } else {
            let winning_total = match outcome {
                Outcome::A => total_a,
                Outcome::B => total_b,
                Outcome::None => return err!(ErrorCode::NotResolved),
            };
            let won = (side == 0 && outcome == Outcome::A) || (side == 1 && outcome == Outcome::B);
            if won {
                let pool = (total_a as u128)
                    .checked_add(total_b as u128)
                    .ok_or(ErrorCode::MathOverflow)?;
                let share = (stake as u128)
                    .checked_mul(pool)
                    .ok_or(ErrorCode::MathOverflow)?
                    .checked_div(winning_total as u128)
                    .ok_or(ErrorCode::MathOverflow)?;
                u64::try_from(share).map_err(|_| ErrorCode::MathOverflow)?
            } else {
                0
            }
        };

        ctx.accounts.bet.claimed = true;

        if payout > 0 {
            let seeds: &[&[u8]] = &[b"market", rip_key.as_ref(), &kind_arr, &bump_arr];
            let signer_seeds = &[seeds];
            token::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    Transfer {
                        from: ctx.accounts.vault.to_account_info(),
                        to: ctx.accounts.user_ata.to_account_info(),
                        authority: ctx.accounts.market.to_account_info(),
                    },
                    signer_seeds,
                ),
                payout,
            )?;
        }

        emit!(Claimed {
            rip: rip_key,
            market: market_key,
            user: user_key,
            payout,
            refund,
            ts: now,
        });
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(
        init,
        seeds = [b"config", authority.key().as_ref()],
        bump,
        payer = authority,
        space = 8 + Config::LEN
    )]
    pub config: Account<'info, Config>,

    #[account(
        init,
        seeds = [b"usdc_mint"],
        bump,
        payer = authority,
        mint::decimals = 6,
        mint::authority = config,
    )]
    pub usdc_mint: Account<'info, Mint>,

    #[account(mut)]
    pub authority: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SetResolver<'info> {
    #[account(
        mut,
        seeds = [b"config", authority.key().as_ref()],
        bump = config.bump,
        has_one = authority @ ErrorCode::Unauthorized,
    )]
    pub config: Account<'info, Config>,

    pub authority: Signer<'info>,
}

#[derive(Accounts)]
pub struct Faucet<'info> {
    #[account(
        seeds = [b"config", config.authority.as_ref()],
        bump = config.bump,
    )]
    pub config: Account<'info, Config>,

    #[account(
        mut,
        address = config.usdc_mint @ ErrorCode::InvalidMint,
    )]
    pub usdc_mint: Account<'info, Mint>,

    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = usdc_mint,
        associated_token::authority = user,
    )]
    pub user_ata: Account<'info, TokenAccount>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreateRip<'info> {
    #[account(
        mut,
        seeds = [b"config", config.authority.as_ref()],
        bump = config.bump,
    )]
    pub config: Box<Account<'info, Config>>,

    #[account(address = config.usdc_mint @ ErrorCode::InvalidMint)]
    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(
        init,
        seeds = [b"rip".as_ref(), config.rip_count.to_le_bytes().as_ref()],
        bump,
        payer = ripper,
        space = 8 + Rip::LEN
    )]
    pub rip: Box<Account<'info, Rip>>,

    #[account(
        init,
        seeds = [b"market".as_ref(), rip.key().as_ref(), [0u8].as_ref()],
        bump,
        payer = ripper,
        space = 8 + Market::LEN
    )]
    pub hit_brick_market: Box<Account<'info, Market>>,

    #[account(
        init,
        seeds = [b"market".as_ref(), rip.key().as_ref(), [1u8].as_ref()],
        bump,
        payer = ripper,
        space = 8 + Market::LEN
    )]
    pub chase_market: Box<Account<'info, Market>>,

    #[account(
        init,
        seeds = [b"vault", hit_brick_market.key().as_ref()],
        bump,
        payer = ripper,
        token::mint = usdc_mint,
        token::authority = hit_brick_market,
    )]
    pub hit_brick_vault: Box<Account<'info, TokenAccount>>,

    #[account(
        init,
        seeds = [b"vault", chase_market.key().as_ref()],
        bump,
        payer = ripper,
        token::mint = usdc_mint,
        token::authority = chase_market,
    )]
    pub chase_vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub ripper: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(side: u8)]
pub struct PlaceBet<'info> {
    #[account(
        mut,
        seeds = [b"config", config.authority.as_ref()],
        bump = config.bump,
    )]
    pub config: Box<Account<'info, Config>>,

    #[account(
        seeds = [b"rip".as_ref(), rip.id.to_le_bytes().as_ref()],
        bump = rip.bump,
    )]
    pub rip: Box<Account<'info, Rip>>,

    #[account(
        mut,
        constraint = market.rip == rip.key() @ ErrorCode::MarketRipMismatch,
        constraint = market.key() == rip.hit_brick_market || market.key() == rip.chase_market @ ErrorCode::MarketRipMismatch,
    )]
    pub market: Box<Account<'info, Market>>,

    #[account(
        init_if_needed,
        payer = bettor,
        seeds = [b"bet".as_ref(), market.key().as_ref(), bettor.key().as_ref(), side.to_le_bytes().as_ref()],
        bump,
        space = 8 + Bet::LEN
    )]
    pub bet: Box<Account<'info, Bet>>,

    #[account(
        init_if_needed,
        payer = bettor,
        seeds = [b"user", bettor.key().as_ref()],
        bump,
        space = 8 + UserStats::LEN
    )]
    pub user_stats: Box<Account<'info, UserStats>>,

    #[account(
        mut,
        constraint = bettor_ata.mint == config.usdc_mint @ ErrorCode::InvalidMint,
        constraint = bettor_ata.owner == bettor.key() @ ErrorCode::InvalidOwner,
    )]
    pub bettor_ata: Box<Account<'info, TokenAccount>>,

    #[account(
        mut,
        seeds = [b"vault", market.key().as_ref()],
        bump,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub bettor: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct LockRip<'info> {
    #[account(
        mut,
        seeds = [b"rip".as_ref(), rip.id.to_le_bytes().as_ref()],
        bump = rip.bump,
        constraint = rip.ripper == ripper.key() @ ErrorCode::NotRipper,
    )]
    pub rip: Account<'info, Rip>,

    pub ripper: Signer<'info>,
}

#[derive(Accounts)]
pub struct ResolveRip<'info> {
    #[account(
        mut,
        seeds = [b"rip".as_ref(), rip.id.to_le_bytes().as_ref()],
        bump = rip.bump,
        constraint = rip.resolver == resolver.key() @ ErrorCode::NotResolver,
    )]
    pub rip: Account<'info, Rip>,

    #[account(
        mut,
        address = rip.hit_brick_market @ ErrorCode::MarketRipMismatch,
    )]
    pub hit_brick_market: Account<'info, Market>,

    #[account(
        mut,
        address = rip.chase_market @ ErrorCode::MarketRipMismatch,
    )]
    pub chase_market: Account<'info, Market>,

    pub resolver: Signer<'info>,
}

#[derive(Accounts)]
pub struct TriggerRefund<'info> {
    #[account(
        mut,
        seeds = [b"rip".as_ref(), rip.id.to_le_bytes().as_ref()],
        bump = rip.bump,
    )]
    pub rip: Account<'info, Rip>,

    pub caller: Signer<'info>,
}

#[derive(Accounts)]
pub struct Claim<'info> {
    #[account(
        seeds = [b"rip".as_ref(), rip.id.to_le_bytes().as_ref()],
        bump = rip.bump,
    )]
    pub rip: Box<Account<'info, Rip>>,

    #[account(
        constraint = market.rip == rip.key() @ ErrorCode::MarketRipMismatch,
        constraint = market.key() == rip.hit_brick_market || market.key() == rip.chase_market @ ErrorCode::MarketRipMismatch,
    )]
    pub market: Box<Account<'info, Market>>,

    #[account(
        mut,
        seeds = [b"bet".as_ref(), market.key().as_ref(), user.key().as_ref(), bet.side.to_le_bytes().as_ref()],
        bump = bet.bump,
    )]
    pub bet: Box<Account<'info, Bet>>,

    #[account(
        mut,
        seeds = [b"vault", market.key().as_ref()],
        bump,
    )]
    pub vault: Box<Account<'info, TokenAccount>>,

    #[account(address = vault.mint @ ErrorCode::InvalidMint)]
    pub usdc_mint: Box<Account<'info, Mint>>,

    #[account(
        init_if_needed,
        payer = user,
        associated_token::mint = usdc_mint,
        associated_token::authority = user,
    )]
    pub user_ata: Box<Account<'info, TokenAccount>>,

    #[account(mut)]
    pub user: Signer<'info>,

    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[account]
pub struct Config {
    pub bump: u8,
    pub authority: Pubkey,
    pub is_active: bool,
    pub is_paused: bool,
    pub version: u8,
    pub resolver: Pubkey,
    pub usdc_mint: Pubkey,
    pub rip_count: u64,
    pub bet_count: u64,
    pub volume: u64,
    pub unique_bettors: u64,
}

impl Config {
    pub const LEN: usize = 1 + 32 + 1 + 1 + 1 + 32 + 32 + 8 + 8 + 8 + 8;
}

#[account]
pub struct UserStats {
    pub user: Pubkey,
    pub bets: u64,
    pub bump: u8,
}

impl UserStats {
    pub const LEN: usize = 32 + 8 + 1;
}

#[account]
pub struct Rip {
    pub id: u64,
    pub ripper: Pubkey,
    pub pack_name: String,
    pub pack_price: u64,
    pub chase_threshold: u64,
    pub status: RipStatus,
    pub created_at: i64,
    pub lock_slot: u64,
    pub locked_at: i64,
    pub resolver: Pubkey,
    pub pulled_value: u64,
    pub rip_signature: [u8; 64],
    pub refund_mode: bool,
    pub hit_brick_market: Pubkey,
    pub chase_market: Pubkey,
    pub bump: u8,
}

impl Rip {
    pub const LEN: usize =
        8 + 32 + (4 + MAX_PACK_NAME_LEN) + 8 + 8 + 1 + 8 + 8 + 8 + 32 + 8 + 64 + 1 + 32 + 32 + 1;
}

#[account]
pub struct Market {
    pub rip: Pubkey,
    pub kind: MarketKind,
    pub total_a: u64,
    pub total_b: u64,
    pub outcome: Outcome,
    pub bump: u8,
}

impl Market {
    pub const LEN: usize = 32 + 1 + 8 + 8 + 1 + 1;
}

#[account]
pub struct Bet {
    pub user: Pubkey,
    pub market: Pubkey,
    pub side: u8,
    pub amount: u64,
    pub claimed: bool,
    pub bump: u8,
}

impl Bet {
    pub const LEN: usize = 32 + 32 + 1 + 8 + 1 + 1;
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum RipStatus {
    Open,
    Locked,
    Resolved,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum MarketKind {
    HitBrick,
    Chase,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug)]
pub enum Outcome {
    None,
    A,
    B,
}

#[event]
pub struct RipCreated {
    pub rip: Pubkey,
    pub id: u64,
    pub ripper: Pubkey,
    pub pack_name: String,
    pub pack_price: u64,
    pub chase_threshold: u64,
    pub hit_brick_market: Pubkey,
    pub chase_market: Pubkey,
    pub ts: i64,
}

#[event]
pub struct BetPlaced {
    pub rip: Pubkey,
    pub market: Pubkey,
    pub kind: u8,
    pub user: Pubkey,
    pub side: u8,
    pub amount: u64,
    pub total_a: u64,
    pub total_b: u64,
    pub slot: u64,
    pub ts: i64,
}

#[event]
pub struct RipLocked {
    pub rip: Pubkey,
    pub ripper: Pubkey,
    pub lock_slot: u64,
    pub ts: i64,
}

#[event]
pub struct RipResolved {
    pub rip: Pubkey,
    pub pulled_value: u64,
    pub rip_signature: [u8; 64],
    pub hit: bool,
    pub chase: bool,
    pub ts: i64,
}

#[event]
pub struct RefundTriggered {
    pub rip: Pubkey,
    pub ts: i64,
}

#[event]
pub struct Claimed {
    pub rip: Pubkey,
    pub market: Pubkey,
    pub user: Pubkey,
    pub payout: u64,
    pub refund: bool,
    pub ts: i64,
}

#[error_code]
pub enum ErrorCode {
    #[msg("Math overflow occurred")]
    MathOverflow,
    #[msg("Unauthorized access")]
    Unauthorized,
    #[msg("Rip is not open")]
    RipNotOpen,
    #[msg("Rip is not locked")]
    RipNotLocked,
    #[msg("Signer is not the ripper")]
    NotRipper,
    #[msg("Signer is not the resolver")]
    NotResolver,
    #[msg("Bet already claimed")]
    AlreadyClaimed,
    #[msg("Rip is not resolved")]
    NotResolved,
    #[msg("Refund timeout not reached")]
    TimeoutNotReached,
    #[msg("Invalid side")]
    InvalidSide,
    #[msg("Invalid amount")]
    InvalidAmount,
    #[msg("Pack name too long")]
    NameTooLong,
    #[msg("Chase threshold must be at least the pack price")]
    InvalidThreshold,
    #[msg("Invalid mint")]
    InvalidMint,
    #[msg("Invalid token account owner")]
    InvalidOwner,
    #[msg("Market does not belong to rip")]
    MarketRipMismatch,
    #[msg("Rip is in refund mode")]
    RefundMode,
}
