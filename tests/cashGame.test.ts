import { describe, it, expect } from 'vitest';
import { CashGame, HUMAN_ID } from '../src/game/cashGame';
import { decide } from '../src/ai/bot';
import { PROFILES, type BotProfile } from '../src/ai/profiles';
import { chenScore, handClass } from '../src/ai/preflop';
import { parseCards } from '../src/engine/cards';
import { createRng } from '../src/engine/rng';
import { positionNames } from '../src/game/positions';

describe('preflop helpers', () => {
  it('chen scores', () => {
    expect(chenScore(parseCards('As Ad'))).toBe(20);
    expect(chenScore(parseCards('Ks Qs'))).toBe(10);
    expect(chenScore(parseCards('7c 2d'))).toBe(-1);
    expect(chenScore(parseCards('2c 2d'))).toBe(5);
  });
  it('hand class', () => {
    expect(handClass(parseCards('Ks As'))).toBe('AKs');
    expect(handClass(parseCards('9d Tc'))).toBe('T9o');
  });
  it('positions', () => {
    expect(positionNames(6)).toEqual(['BTN', 'SB', 'BB', 'UTG', 'HJ', 'CO']);
    expect(positionNames(2)).toEqual(['BTN', 'BB']);
  });
});

/** Play the human seat with a solid bot so we can simulate whole sessions. */
function autoplay(game: CashGame, hands: number, humanProfile: BotProfile = PROFILES.grinder) {
  const vpip: Record<string, { hands: number; played: number }> = {};
  for (let h = 0; h < hands && game.canStartHand(); h++) {
    const hand = game.startHand();
    const voluntarily = new Set<string>();
    while (!hand.isComplete) {
      const id = hand.toActId!;
      const style = id === HUMAN_ID ? 'human' : game.seatOf(id)!.profile!.style;
      const action = id === HUMAN_ID ? decide(game.botView(), humanProfile, game.rng) : game.botAct();
      if (id === HUMAN_ID) game.act(action);
      if (hand.street === 'preflop' || hand.board.length === 3) {
        if (['call', 'bet', 'raise'].includes(action.type)) voluntarily.add(style);
      }
    }
    for (const p of hand.players) {
      const style = p.id === HUMAN_ID ? 'human' : (game.seatOf(p.id)?.profile?.style ?? 'gone');
      vpip[style] ??= { hands: 0, played: 0 };
      vpip[style].hands++;
    }
    for (const s of voluntarily) vpip[s] && vpip[s].played++;
  }
  return vpip;
}

describe('CashGame', () => {
  it('runs thousands of bot hands without errors, chips are conserved', () => {
    const game = new CashGame({ smallBlind: 10, bigBlind: 20, botBuyIn: 2000, humanStack: 1_000_000, rng: createRng(7) });
    let injected = 0;
    const startTotal = game.seats.reduce((s, x) => s + x.stack, 0);
    for (let h = 0; h < 2000; h++) {
      const before = game.seats.reduce((s, x) => s + x.stack, 0);
      game.startHand();
      while (!game.hand!.isComplete) {
        if (game.isHumanTurn()) game.act(decide(game.botView(), PROFILES.shark, game.rng));
        else game.botAct();
      }
      const after = game.seats.reduce((s, x) => s + x.stack, 0);
      injected += after - before; // new bots buying in
      expect(game.seats.every((s) => s.stack >= 0)).toBe(true);
    }
    const endTotal = game.seats.reduce((s, x) => s + x.stack, 0);
    expect(endTotal).toBe(startTotal + injected);
    expect(injected % 2000).toBe(0);
  });

  it('button moves one seat each hand', () => {
    const game = new CashGame({ smallBlind: 10, bigBlind: 20, botBuyIn: 2000, humanStack: 2000, rng: createRng(1) });
    game.startHand();
    const b1 = game.buttonSeat;
    while (!game.hand!.isComplete) game.act({ type: game.hand!.legalActions().canCheck ? 'check' : 'fold' });
    game.startHand();
    expect(game.buttonSeat).toBe((b1 + 1) % 6);
  });

  it('loose styles play more hands than tight styles', () => {
    const game = new CashGame({ smallBlind: 10, bigBlind: 20, botBuyIn: 100_000, humanStack: 100_000, rng: createRng(99) });
    const stats = autoplay(game, 1500);
    const rate = (s: string) => stats[s]!.played / stats[s]!.hands;
    expect(rate('Maniac')).toBeGreaterThan(rate('Rock') + 0.2);
    expect(rate('Calling Station')).toBeGreaterThan(rate('Rock'));
  });
});

describe('CashGame: busted bots', () => {
  it('stay in their seat until the next hand starts, then get replaced', () => {
    const game = new CashGame({ smallBlind: 10, bigBlind: 20, botBuyIn: 2000, humanStack: 100_000, rng: createRng(5) });
    // Make one bot tiny so it busts quickly.
    for (let h = 0; h < 500; h++) {
      game.seats[1]!.stack = Math.min(game.seats[1]!.stack, 30);
      const victim = game.seats[1]!;
      game.startHand();
      while (!game.hand!.isComplete) {
        if (game.isHumanTurn()) game.act({ type: game.hand!.legalActions().raiseKind ? 'raise' : 'call', amount: game.hand!.legalActions().maxRaiseTo });
        else game.botAct();
      }
      if (victim.stack === 0 && game.hand!.players.some((p) => p.id === victim.id)) {
        expect(game.seats[1]).toBe(victim); // still seated for the review
        expect(game.tableNews.join()).toMatch(victim.name);
        game.startHand();
        expect(game.seats[1]).not.toBe(victim);
        expect(game.seats[1]!.joinedHand).toBe(game.handNumber);
        return;
      }
    }
    throw new Error('bot never busted');
  });
});
