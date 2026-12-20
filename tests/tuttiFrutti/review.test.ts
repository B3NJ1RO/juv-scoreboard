import { describe, expect, it } from 'vitest';
import {
  buildGroupAnswerSlides,
  getWrappedCarouselIndex,
  resolveActiveAnswerSlideIndex,
} from '@/domain/tuttiFrutti';
import type {
  TuttiFruttiMatchGroupInfo,
  TuttiFruttiRoundSectionInfo,
} from '@/types/tuttiFrutti';

const groups: TuttiFruttiMatchGroupInfo[] = [
  { groupId: 'g2', groupName: 'Los Valientes', groupColor: '#ff0000', groupOrder: 2 },
  { groupId: 'g1', groupName: 'Los Sabios', groupColor: '#00ff00', groupOrder: 1 },
  { groupId: 'g3', groupName: 'Los Rápidos', groupColor: '#0000ff', groupOrder: 3 },
];

const sections: TuttiFruttiRoundSectionInfo[] = [
  { id: 's2', sectionId: 'cat-2', name: 'Animales', displayOrder: 1 },
  { id: 's1', sectionId: 'cat-1', name: 'Países', displayOrder: 0 },
];

describe('buildGroupAnswerSlides', () => {
  it('incluye todos los grupos aunque no hayan enviado respuestas', () => {
    const slides = buildGroupAnswerSlides(groups, sections, [
      {
        groupId: 'g1',
        finishOrder: 1,
        submittedAt: '2026-12-20T12:00:10.000Z',
        answers: {
          s1: { answerText: 'Perú', score: 100 },
          s2: { answerText: 'Pato', score: 50 },
        },
      },
    ]);

    expect(slides.map((slide) => slide.groupId)).toEqual(['g1', 'g2', 'g3']);
    expect(slides.map((slide) => slide.hasSubmission)).toEqual([true, false, false]);
    expect(slides[0]?.totalScore).toBe(150);
    expect(slides[0]?.finishOrder).toBe(1);
    expect(slides[1]?.totalScore).toBe(0);
    expect(slides[1]?.finishOrder).toBeNull();
  });

  it('ordena secciones por displayOrder y rellena respuestas ausentes', () => {
    const slides = buildGroupAnswerSlides(groups, sections, [
      {
        groupId: 'g1',
        finishOrder: 1,
        submittedAt: '2026-12-20T12:00:10.000Z',
        answers: {
          s2: { answerText: 'Pato', score: 50 },
        },
      },
    ]);

    const first = slides[0];
    expect(first?.answers.map((answer) => answer.roundSectionId)).toEqual([
      's1',
      's2',
    ]);
    expect(first?.answers[0]).toMatchObject({
      sectionName: 'Países',
      answerText: '',
      score: 0,
    });
    expect(first?.answers[1]).toMatchObject({
      sectionName: 'Animales',
      answerText: 'Pato',
      score: 50,
    });
  });

  it('devuelve lista vacía si no hay grupos', () => {
    expect(buildGroupAnswerSlides([], sections, [])).toEqual([]);
  });
});

describe('getWrappedCarouselIndex', () => {
  it('navega en forma circular y tolera listas vacías', () => {
    expect(getWrappedCarouselIndex(0, 3, 1)).toBe(1);
    expect(getWrappedCarouselIndex(2, 3, 1)).toBe(0);
    expect(getWrappedCarouselIndex(0, 3, -1)).toBe(2);
    expect(getWrappedCarouselIndex(0, 0, 1)).toBe(0);
  });
});

describe('resolveActiveAnswerSlideIndex', () => {
  const slides = [
    { groupId: 'g1', hasSubmission: false },
    { groupId: 'g2', hasSubmission: true },
    { groupId: 'g3', hasSubmission: true },
  ];

  it('prioriza el grupo seleccionado por el operador', () => {
    expect(resolveActiveAnswerSlideIndex(slides, 'g3')).toBe(2);
  });

  it('usa el primer envío o el primer grupo como respaldo', () => {
    expect(resolveActiveAnswerSlideIndex(slides, null)).toBe(1);
    expect(resolveActiveAnswerSlideIndex(slides, 'inexistente')).toBe(1);
    expect(
      resolveActiveAnswerSlideIndex(
        [
          { groupId: 'g1', hasSubmission: false },
          { groupId: 'g2', hasSubmission: false },
        ],
        null
      )
    ).toBe(0);
    expect(resolveActiveAnswerSlideIndex([], 'g1')).toBe(0);
  });
});
