import { describe, expect, it } from 'vitest';
import {
  applyTaskToggleToChecklist,
  assertChecklistComplete,
  buildChecklistSnapshot,
  summarizeChecklist,
  validateTemplateTasks,
} from '../services/cleaningOps.js';
import { isAllowedManualStatusTransition } from '../config/businessRules.js';

describe('Cleaning Checklist Domain Rules & Security', () => {
  it('blocks bypassing cleaning via manual POR ASEAR -> DISPONIBLE status transition', () => {
    expect(isAllowedManualStatusTransition('POR ASEAR', 'DISPONIBLE')).toBe(false);
    expect(isAllowedManualStatusTransition('OCUPADA', 'POR ASEAR')).toBe(true);
    expect(isAllowedManualStatusTransition('POR ASEAR', 'CERRADA')).toBe(true);
  });

  it('validates template tasks: rejects empty list, blank names, oversized names, and duplicate IDs', () => {
    expect(() => validateTemplateTasks([])).toThrow(/al menos una tarea/i);
    expect(() => validateTemplateTasks('not-an-array')).toThrow(/lista válida/i);
    expect(() => validateTemplateTasks([{ name: '   ' }])).toThrow(/no puede estar vacío/i);
    expect(() => validateTemplateTasks([{ name: 'a'.repeat(121) }])).toThrow(/excede 120/i);

    const dupId = '11111111-1111-4111-8111-111111111111';
    expect(() =>
      validateTemplateTasks([
        { id: dupId, name: 'Tarea 1' },
        { id: dupId, name: 'Tarea 2' },
      ])
    ).toThrow(/duplicados/i);

    const valid = validateTemplateTasks([
      { id: dupId, name: '  Tender cama  ' },
      { name: 'Ventilar habitación' },
    ]);
    expect(valid).toEqual([
      { id: dupId, name: 'Tender cama' },
      { id: undefined, name: 'Ventilar habitación' },
    ]);
  });

  it('creates an independent snapshot starting at 0% and isolates active cycles from template changes', () => {
    const template = [
      { id: 't2', name: 'Tender cama', position: 2 },
      { id: 't1', name: 'Retirar sábanas', position: 1 },
    ];

    const snapshot = buildChecklistSnapshot(template);
    expect(snapshot.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(snapshot.every((t) => !t.completed)).toBe(true);

    // Mutating source template does not affect snapshot
    template[0].name = 'Modificada';
    expect(snapshot[1].name).toBe('Tender cama');
  });

  it('toggles tasks individually without overwriting sibling tasks and supports unchecking', () => {
    const initial = buildChecklistSnapshot([
      { id: 't1', name: 'Tarea 1', position: 1 },
      { id: 't2', name: 'Tarea 2', position: 2 },
    ]);

    const afterFirst = applyTaskToggleToChecklist(
      initial,
      't1',
      true,
      'user-1',
      '2026-12-23T22:00:00.000Z'
    );
    expect(afterFirst[0].completed).toBe(true);
    expect(afterFirst[0].completedBy).toBe('user-1');
    expect(afterFirst[1].completed).toBe(false);

    const afterSecond = applyTaskToggleToChecklist(
      afterFirst,
      't2',
      true,
      'user-2',
      '2026-12-23T22:01:00.000Z'
    );
    expect(summarizeChecklist(afterSecond)).toEqual({
      totalTasks: 2,
      completedTasks: 2,
      isComplete: true,
    });

    const afterUncheck = applyTaskToggleToChecklist(
      afterSecond,
      't1',
      false,
      'user-2',
      '2026-12-23T22:02:00.000Z'
    );
    expect(afterUncheck[0].completed).toBe(false);
    expect(afterUncheck[0].completedAt).toBeNull();
    expect(afterUncheck[1].completed).toBe(true);

    expect(() =>
      applyTaskToggleToChecklist(
        afterUncheck,
        'non-existent',
        true,
        'user-1',
        '2026-12-23T22:03:00.000Z'
      )
    ).toThrow(/no encontrada/i);
  });

  it('blocks completion on server when checklist is empty or incomplete', () => {
    expect(() => assertChecklistComplete([])).toThrow(/no tiene tareas/i);

    const partial = [
      {
        id: 't1',
        name: 'Tarea 1',
        position: 1,
        completed: true,
        completedAt: '2026-12-23T22:00:00.000Z',
        completedBy: 'user-1',
      },
      {
        id: 't2',
        name: 'Tarea 2',
        position: 2,
        completed: false,
        completedAt: null,
        completedBy: null,
      },
    ];
    expect(() => assertChecklistComplete(partial)).toThrow(/Falta 1 tarea/i);

    const complete = partial.map((t) => ({ ...t, completed: true }));
    expect(() => assertChecklistComplete(complete)).not.toThrow();
  });
});
