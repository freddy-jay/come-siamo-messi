import { escapeHtml } from "../text.ts";
import type { CourseCopy } from "./types.ts";

export interface PracticeChoice {
  readonly id: string;
  readonly label: string;
  readonly feedback: string;
}

export interface PracticeExercise {
  readonly id: string;
  readonly scenario: string;
  readonly assumption: string;
  readonly prompt: string;
  readonly choices: readonly PracticeChoice[];
  readonly supportedChoice: string;
  readonly reasoning: string;
}

export interface PracticeFeedback {
  readonly outcome: "supported" | "reconsider";
  readonly message: string;
}

export function evaluatePractice(exercise: PracticeExercise, choiceId: string): PracticeFeedback | null {
  const choice = exercise.choices.find(item => item.id === choiceId);
  if (!choice) return null;
  return { outcome: choice.id === exercise.supportedChoice ? "supported" : "reconsider", message: choice.feedback };
}

export function renderPractice(exercise: PracticeExercise, phase: "prediction" | "application", copy: CourseCopy): string {
  const { t } = copy;
  return `<section class="lesson-practice" data-practice="${escapeHtml(exercise.id)}" aria-labelledby="practice-${escapeHtml(exercise.id)}">
    <p class="lesson-eyebrow">${t`Un caso da ragionare · facoltativo`}</p>
    <h2 id="practice-${escapeHtml(exercise.id)}">${phase === "prediction" ? t`Tu che cosa ne dedurresti?` : t`E in questa situazione diversa?`}</h2>
    <p class="practice-scenario">${escapeHtml(exercise.scenario)}</p>
    <p class="practice-assumption">${escapeHtml(exercise.assumption)}</p>
    <form>
      <fieldset><legend class="practice-question">${escapeHtml(exercise.prompt)}</legend>
        ${exercise.choices.map(choice => `<label class="practice-choice"><input type="radio" name="choice-${escapeHtml(exercise.id)}" value="${escapeHtml(choice.id)}" required><span>${escapeHtml(choice.label)}</span></label>`).join("")}
      </fieldset>
      <div class="practice-actions"><button class="practice-submit" type="submit">${t`Confronta il ragionamento`}</button><button class="practice-reveal" type="button" data-practice-reveal>${t`Leggi la spiegazione`}</button></div>
    </form>
    <div class="practice-feedback" aria-live="polite" aria-atomic="true" tabindex="-1"></div>
  </section>`;
}

export function renderPracticeFeedback(exercise: PracticeExercise, feedback: PracticeFeedback | null, copy: CourseCopy): string {
  const { t } = copy;
  const title = feedback === null ? t`Il ragionamento` : feedback.outcome === "supported" ? t`Il passaggio che conta` : t`C’è una distinzione da fare`;
  return `<h3>${title}</h3>${feedback ? `<p>${escapeHtml(feedback.message)}</p>` : ""}<p>${escapeHtml(exercise.reasoning)}</p>`;
}
