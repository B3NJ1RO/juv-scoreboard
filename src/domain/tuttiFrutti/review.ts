import type {
  TuttiFruttiMatchGroupInfo,
  TuttiFruttiRoundSectionInfo,
  TuttiFruttiScore,
} from '@/types/tuttiFrutti';

export interface TuttiFruttiAnswerSubmissionLike {
  groupId: string;
  finishOrder: number;
  submittedAt: string;
  answers: Record<
    string,
    { answerText: string; score: TuttiFruttiScore }
  >;
}

export interface TuttiFruttiGroupAnswerSlideRow {
  roundSectionId: string;
  sectionName: string;
  displayOrder: number;
  answerText: string;
  score: TuttiFruttiScore;
}

export interface TuttiFruttiGroupAnswerSlide {
  groupId: string;
  groupName: string;
  groupColor: string;
  groupOrder: number;
  hasSubmission: boolean;
  finishOrder: number | null;
  submittedAt: string | null;
  totalScore: number;
  answers: TuttiFruttiGroupAnswerSlideRow[];
}

/**
 * Construye una "diapositiva" de respuestas por cada grupo de la partida,
 * incluyendo los grupos que no enviaron. Cada diapositiva alinea las 7
 * secciones de la ronda con la respuesta y puntuación del grupo.
 */
export function buildGroupAnswerSlides(
  groups: readonly TuttiFruttiMatchGroupInfo[],
  sections: readonly TuttiFruttiRoundSectionInfo[],
  submissions: readonly TuttiFruttiAnswerSubmissionLike[]
): TuttiFruttiGroupAnswerSlide[] {
  const submissionByGroup = new Map<string, TuttiFruttiAnswerSubmissionLike>();
  for (const submission of submissions) {
    submissionByGroup.set(submission.groupId, submission);
  }

  const orderedGroups = [...groups].sort(
    (a, b) =>
      a.groupOrder - b.groupOrder || a.groupName.localeCompare(b.groupName)
  );
  const orderedSections = [...sections].sort(
    (a, b) =>
      a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)
  );

  return orderedGroups.map((group) => {
    const submission = submissionByGroup.get(group.groupId) ?? null;
    const answers = orderedSections.map<TuttiFruttiGroupAnswerSlideRow>(
      (section) => {
        const answer = submission?.answers[section.id];
        return {
          roundSectionId: section.id,
          sectionName: section.name,
          displayOrder: section.displayOrder,
          answerText: answer?.answerText ?? '',
          score: answer?.score ?? 0,
        };
      }
    );
    const totalScore = submission
      ? Object.values(submission.answers).reduce(
          (sum, answer) => sum + answer.score,
          0
        )
      : 0;

    return {
      groupId: group.groupId,
      groupName: group.groupName,
      groupColor: group.groupColor,
      groupOrder: group.groupOrder,
      hasSubmission: Boolean(submission),
      finishOrder: submission?.finishOrder ?? null,
      submittedAt: submission?.submittedAt ?? null,
      totalScore,
      answers,
    };
  });
}

/** Índice circular para navegar diapositivas/grupos con anterior/siguiente. */
export function getWrappedCarouselIndex(
  currentIndex: number,
  count: number,
  delta: number
): number {
  if (count <= 0) return 0;
  const normalized = ((currentIndex + delta) % count + count) % count;
  return Number.isFinite(normalized) ? normalized : 0;
}

/**
 * Resuelve la diapositiva activa a partir de la selección persistida por el
 * operador (`review_group_id`). Si aún no hay selección, usa el primer grupo
 * con envío o el primero de la lista, igual que la pantalla del operador.
 */
export function resolveActiveAnswerSlideIndex(
  slides: readonly Pick<
    TuttiFruttiGroupAnswerSlide,
    'groupId' | 'hasSubmission'
  >[],
  preferredGroupId: string | null | undefined
): number {
  if (slides.length === 0) return 0;
  if (preferredGroupId) {
    const preferredIndex = slides.findIndex(
      (slide) => slide.groupId === preferredGroupId
    );
    if (preferredIndex >= 0) return preferredIndex;
  }
  const firstSubmitted = slides.findIndex((slide) => slide.hasSubmission);
  return firstSubmitted >= 0 ? firstSubmitted : 0;
}
