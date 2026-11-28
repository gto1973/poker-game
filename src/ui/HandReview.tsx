/**
 * Hand review: shown after every hand. Reveals everyone's cards (including
 * folded hands) and what each player would have had if all five board cards
 * had been dealt, so you can check whether a fold was right.
 */
import type { HoldemHand, Street } from '../engine/holdem';
import { evaluate, describeScore } from '../engine/evaluator';
import { eventText } from '../game/handLog';
import { CardView } from './CardView';
import { chips } from './format';

interface Props {
  hand: HoldemHand;
  nameOf: (id: string) => string;
  /** Position name per player index in the hand. */
  positions: string[];
  humanId: string;
  onClose: () => void;
}

const STREET_TEXT: Record<Street, string> = {
  preflop: 'before the flop',
  flop: 'on the flop',
  turn: 'on the turn',
  river: 'on the river',
  showdown: 'at showdown',
};

export function HandReview({ hand, nameOf, positions, humanId, onClose }: Props) {
  const result = hand.result!;
  const dealt = hand.board.length;
  const full = hand.fullBoard();
  const scores = hand.players.map((p) => evaluate([...p.hole, ...full]));
  const best = Math.max(...scores);
  const someoneFolded = hand.players.some((p) => p.folded);
  const whatIf = dealt < 5 || someoneFolded;
  const wins = hand.events.filter((e) => e.type === 'win');

  return (
    <div class="modal-backdrop fullscreen" onClick={onClose}>
      <div class="sheet review" onClick={(e) => e.stopPropagation()}>
        <div class="sheet-head">
          <div class="sheet-title">Hand review</div>
          <button class="btn-link" onClick={onClose}>✕</button>
        </div>

        <div class="review-wins">
          {wins.map((e) => (
            <div>{eventText(e, nameOf)}</div>
          ))}
          {!result.showdown && <div class="muted small">No showdown: everyone else folded, so the winner didn't have to show.</div>}
        </div>

        <div class="sheet-label">Board</div>
        <div class="review-board">
          {full.map((c, i) => (
            <CardView card={c} size="sm" dim={i >= dealt} />
          ))}
          {dealt < 5 && <span class="muted small">faded = not dealt (would have come next)</span>}
        </div>

        <div class="sheet-label">Players</div>
        {hand.players.map((p, i) => {
          const net = result.net[p.id]!;
          const won = result.winnings[p.id]! > 0;
          const fold = hand.foldStreet(p.id);
          const status = won
            ? `Won ${chips(result.winnings[p.id]!)}`
            : fold
              ? `Folded ${STREET_TEXT[fold]}`
              : result.showdown
                ? 'Lost at showdown'
                : 'Lost';
          const actual = !p.folded && dealt >= 3 ? describeScore(evaluate([...p.hole, ...hand.board])) : null;
          const isBest = scores[i] === best;
          // At a full showdown your actual hand is the full-board hand: star it directly.
          const showStarOnActual = whatIf && !p.folded && dealt === 5;
          return (
            <div class={`review-row${p.id === humanId ? ' me' : ''}`}>
              <div class="review-cards">
                {p.hole.map((c) => (
                  <CardView card={c} size="sm" dim={p.folded} />
                ))}
              </div>
              <div class="review-main">
                <div class="review-name">
                  {nameOf(p.id)} <span class="pos">{positions[i]}</span>
                </div>
                {actual && (
                  <div class={`review-hand${showStarOnActual && isBest ? ' best' : ''}`}>
                    {actual}
                    {showStarOnActual && isBest && ' ★'}
                  </div>
                )}
                {(p.folded || dealt < 5) && (
                  <div class={`review-whatif${isBest ? ' best' : ''}`}>
                    With all 5 cards: {describeScore(scores[i]!)}
                    {isBest && ' ★'}
                  </div>
                )}
              </div>
              <div class={`review-status ${won ? 'pos' : net < 0 ? 'neg' : ''}`}>
                {status}
                {!won && net < 0 && <div class="small">−{chips(-net)}</div>}
              </div>
            </div>
          );
        })}

        {whatIf && (
          <p class="sheet-p muted">
            ★ = best hand if everyone had stayed in until all five board cards were dealt. That's luck, not the right
            decision: a fold can be correct even when the cards would have won. Use it to spot patterns, like folding
            strong hands too often.
          </p>
        )}
      </div>
    </div>
  );
}
