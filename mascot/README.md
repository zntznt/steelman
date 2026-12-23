# Steely

Steely is the steel I-beam who holds the argument up. He is drawn in code, in `src/steely.js`. There
are no image files to make or load. `_retired-steely.svg` is an early sketch, kept for history.

## Where he fits

The page is one structure. The pasted argument rests on a beam across the top. Steely stands under the
beam and holds it. The reader's answers stack up under his feet, and the questions sit beside him.
`mountDesk()` in `src/ui.js` builds that, and passes him one pose per screen.

| Pose | Shown when | What he does |
|---|---|---|
| `input` | start screen | one hand on the beam, waving |
| `family` | picking where to look, or which move | thinking |
| `checklist` | answering the checks | both hands on the beam, attentive |
| `gap` | a weak spot was named | careful, open hand toward the gilt mark |
| `confirmed` | the reader agreed it fits | both hands on the beam, soft |
| `unsure` | not enough to say | both hands on the beam, no mark |
| `easy` | nothing found | both hands on the beam, relaxed |
| `holds` | the reader's answers built a fair case | pleased, small green mark |
| `oops` | the page could not load | scratching his head |

## Rules he must keep

`tests/steely.test.js` checks the first three.

1. **He never leans on the reader.** Yes, no, and doesn't apply get the same face. So does every row in a
   list, "It looks fine to me" included.
2. **He never lets go of the argument.** At least one hand stays on the beam in every pose.
3. **Undecided looks undecided.** Only a named weak spot gets the gilt mark.
4. **He judges the reasoning, not the claim.** A pass gets a small green mark, never a green beam. A bigger
   signal reads as "this is right," and the app never says that.
5. **He is decorative.** He is `aria-hidden`, and the copy already says everything he does.
6. **He keeps still while people read.** One blink after a screen or a tap, then nothing until they act. With
   reduced motion on, he does not move at all.
