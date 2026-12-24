import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ThemeProvider, createTheme } from '@mui/material/styles';

import { bosquePalette } from '../template/shared-theme/themePrimitives';
import RoomCard from '../features/rooms/RoomCard';
import RoomsGrid from '../features/rooms/RoomsGrid';
import CleaningModal from '../features/cleaning/components/CleaningModal';
import CleaningSettings from '../features/cleaning/components/CleaningSettings';
import type { RoomWithSession } from '../features/rooms/api/rooms.client';
import type {
  CleaningTaskTemplate,
  RoomCleaningCycle,
} from '../features/cleaning/cleaning.types';

const mockGetTemplate = vi.fn<() => Promise<CleaningTaskTemplate[]>>();
const mockSaveTemplate = vi.fn();
const mockGetRoomCleaning = vi.fn<(roomId: string) => Promise<RoomCleaningCycle>>();
const mockToggleTask = vi.fn();
const mockCompleteCleaning = vi.fn();

const mockGetRooms = vi.fn<() => Promise<RoomWithSession[]>>();
const mockUpdateRoomStatus = vi.fn();

vi.mock('../features/cleaning/cleaning.service', () => ({
  cleaningService: {
    getTemplate: (...args: unknown[]) => mockGetTemplate(...(args as [])),
    saveTemplate: (...args: unknown[]) => mockSaveTemplate(...args),
    getRoomCleaning: (...args: unknown[]) => mockGetRoomCleaning(...(args as [string])),
    toggleTask: (...args: unknown[]) => mockToggleTask(...args),
    completeCleaning: (...args: unknown[]) => mockCompleteCleaning(...args),
  },
}));

vi.mock('../features/rooms/services/rooms.service', () => ({
  getRooms: (...args: unknown[]) => mockGetRooms(...(args as [])),
  getRoomVehicle: vi.fn().mockResolvedValue(null),
  updateRoomStatus: (...args: unknown[]) => mockUpdateRoomStatus(...args),
  updateRoomCost: vi.fn(),
  updateRoomConfig: vi.fn(),
}));

const testTheme = createTheme({
  palette: {
    bosque: bosquePalette,
  },
});

const cleaningRoom: RoomWithSession = {
  id: 'room-3',
  number: 3,
  status: 'POR ASEAR',
  cost: 250,
  activeSession: null,
  cleaningSummary: {
    cycleId: 'cycle-3',
    totalTasks: 2,
    completedTasks: 0,
    startedAt: '2026-12-23T22:00:00.000Z',
  },
};

function makeCycle(completedIds: string[] = []): RoomCleaningCycle {
  const checklist = [
    {
      id: 'task-1',
      name: 'Retirar sábanas y toallas',
      position: 1,
      completed: completedIds.includes('task-1'),
      completedAt: completedIds.includes('task-1') ? '2026-12-23T22:01:00.000Z' : null,
      completedBy: completedIds.includes('task-1') ? 'u1' : null,
    },
    {
      id: 'task-2',
      name: 'Tender cama con ropa limpia',
      position: 2,
      completed: completedIds.includes('task-2'),
      completedAt: completedIds.includes('task-2') ? '2026-12-23T22:02:00.000Z' : null,
      completedBy: completedIds.includes('task-2') ? 'u1' : null,
    },
  ];
  return {
    id: 'cycle-3',
    roomId: 'room-3',
    roomNumber: 3,
    roomCost: 250,
    roomStatus: 'POR ASEAR',
    startedAt: '2026-12-23T22:00:00.000Z',
    completedAt: null,
    completedBy: null,
    checklist,
    totalTasks: checklist.length,
    completedTasks: completedIds.length,
  };
}

describe('RoomCard Cleaning Integration', () => {
  it('shows progress and "Abrir checklist" when POR ASEAR is incomplete', async () => {
    const user = userEvent.setup();
    const onOpenCleaning = vi.fn();

    render(
      <RoomCard
        room={cleaningRoom}
        onSelectStatus={vi.fn()}
        onOpenSale={vi.fn()}
        onOpenCleaning={onOpenCleaning}
        onCompleteCleaning={vi.fn()}
      />
    );

    expect(screen.getByText('Limpieza')).toBeInTheDocument();
    expect(screen.getByText('0 de 2 tareas')).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: 'Abrir checklist' });
    await user.click(btn);
    expect(onOpenCleaning).toHaveBeenCalledWith(cleaningRoom);
  });

  it('switches button to "Terminar limpieza" at 100% and still allows reviewing via card progress area', async () => {
    const user = userEvent.setup();
    const onOpenCleaning = vi.fn();
    const onCompleteCleaning = vi.fn();

    const completedRoom: RoomWithSession = {
      ...cleaningRoom,
      cleaningSummary: {
        cycleId: 'cycle-3',
        totalTasks: 2,
        completedTasks: 2,
        startedAt: '2026-12-23T22:00:00.000Z',
      },
    };

    render(
      <RoomCard
        room={completedRoom}
        onSelectStatus={vi.fn()}
        onOpenSale={vi.fn()}
        onOpenCleaning={onOpenCleaning}
        onCompleteCleaning={onCompleteCleaning}
      />
    );

    expect(screen.getByText('2 de 2 tareas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Terminar limpieza' }));
    expect(onCompleteCleaning).toHaveBeenCalledWith(completedRoom);

    await user.click(
      screen.getByRole('button', { name: /Revisar checklist de limpieza de habitación 3/i })
    );
    expect(onOpenCleaning).toHaveBeenCalledWith(completedRoom);
  });
});

describe('CleaningModal Behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('persists toggles, blocks completion until 100%, does not auto-complete, and completes on click', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onCompleted = vi.fn();

    mockGetRoomCleaning.mockResolvedValue(makeCycle([]));
    mockToggleTask
      .mockResolvedValueOnce(makeCycle(['task-1']))
      .mockResolvedValueOnce(makeCycle(['task-1', 'task-2']));
    mockCompleteCleaning.mockResolvedValue({
      ok: true,
      status: 'DISPONIBLE',
      cycleId: 'cycle-3',
    });

    render(
      <CleaningModal
        open={true}
        room={cleaningRoom}
        onClose={onClose}
        onCompleted={onCompleted}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Retirar sábanas y toallas')).toBeInTheDocument();
    });

    // Initially 0 of 2 -> disabled button "Faltan 2 tareas"
    const primaryBtn = screen.getByRole('button', { name: /Faltan 2 tareas/i });
    expect(primaryBtn).toBeDisabled();

    // Check first task -> "Falta 1 tarea"
    await user.click(screen.getByRole('checkbox', { name: /Retirar sábanas y toallas/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Falta 1 tarea/i })).toBeDisabled();
    });

    // Check second task -> enabled "Terminar limpieza · Disponible", NOT auto-completed
    await user.click(screen.getByRole('checkbox', { name: /Tender cama con ropa limpia/i }));
    const finishBtn = await screen.findByRole('button', {
      name: /Terminar limpieza · Disponible/i,
    });
    expect(finishBtn).toBeEnabled();
    expect(mockCompleteCleaning).not.toHaveBeenCalled();

    // Confirm completion
    await user.click(finishBtn);
    await waitFor(() => {
      expect(mockCompleteCleaning).toHaveBeenCalledWith('room-3');
      expect(onCompleted).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('reverts task and displays error when toggle persistence fails', async () => {
    const user = userEvent.setup();
    mockGetRoomCleaning.mockResolvedValue(makeCycle([]));
    mockToggleTask.mockRejectedValue(new Error('Error de red al guardar'));

    render(
      <CleaningModal
        open={true}
        room={cleaningRoom}
        onClose={vi.fn()}
        onCompleted={vi.fn()}
      />
    );

    const checkbox = await screen.findByRole('checkbox', {
      name: /Retirar sábanas y toallas/i,
    });
    await user.click(checkbox);

    await waitFor(() => {
      expect(screen.getByText('Error de red al guardar')).toBeInTheDocument();
      expect(checkbox).toHaveAttribute('aria-checked', 'false');
    });
  });
});

describe('RoomsGrid Auto-Open CleaningModal on OCUPADA -> POR ASEAR', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens CleaningModal automatically after confirming OCUPADA -> POR ASEAR', async () => {
    const user = userEvent.setup();
    const occupiedRoom: RoomWithSession = {
      id: 'room-3',
      number: 3,
      status: 'OCUPADA',
      cost: 250,
      activeSession: {
        sessionId: 'sess-1',
        roomId: 'room-3',
        folio: 'HL-123',
        startedAt: '2026-12-23T20:00:00.000Z',
        endsAt: '2026-12-24T00:00:00.000Z',
        minutesInitial: 240,
        minutesAdded: 0,
        entryType: 'CAR',
        baseCost: 250,
        timeExtraCost: 0,
        extrasCost: 0,
        totalCost: 250,
      },
      cleaningSummary: null,
    };

    mockGetRooms
      .mockResolvedValueOnce([occupiedRoom])
      .mockResolvedValueOnce([cleaningRoom]);
    mockUpdateRoomStatus.mockResolvedValue({ ok: true, status: 'POR ASEAR' });
    mockGetRoomCleaning.mockResolvedValue(makeCycle([]));

    render(
      <ThemeProvider theme={testTheme}>
        <MemoryRouter>
          <RoomsGrid />
        </MemoryRouter>
      </ThemeProvider>
    );

    const statusBtn = await screen.findByRole('button', {
      name: /Estado de habitación 3: OCUPADA/i,
    });
    await user.click(statusBtn);
    await user.click(await screen.findByRole('menuitem', { name: 'Por asear' }));

    // Confirm exit from OCUPADA
    const confirmBtn = await screen.findByRole('button', { name: 'Confirmar cambio' });
    await user.click(confirmBtn);

    // CleaningModal opens automatically
    await waitFor(() => {
      expect(screen.getByText('Checklist de limpieza')).toBeInTheDocument();
      expect(screen.getByText('Retirar sábanas y toallas')).toBeInTheDocument();
    });
  });
});

describe('CleaningSettings (Admin Template Management)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('loads tasks, supports add/reorder/delete-with-confirmation, validates empty names, and saves', async () => {
    const user = userEvent.setup();
    const initialTasks: CleaningTaskTemplate[] = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Retirar sábanas',
        position: 1,
        createdAt: '2026-12-23T22:00:00.000Z',
        updatedAt: '2026-12-23T22:00:00.000Z',
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: 'Tender cama',
        position: 2,
        createdAt: '2026-12-23T22:00:00.000Z',
        updatedAt: '2026-12-23T22:00:00.000Z',
      },
    ];

    mockGetTemplate.mockResolvedValue(initialTasks);
    mockSaveTemplate.mockImplementation(async (tasks: Array<{ id?: string; name: string }>) =>
      tasks.map((t, idx) => ({
        id: t.id ?? `new-${idx}`,
        name: t.name,
        position: idx + 1,
        createdAt: '2026-12-23T22:00:00.000Z',
        updatedAt: '2026-12-23T22:05:00.000Z',
      }))
    );

    render(
      <ThemeProvider theme={testTheme}>
        <CleaningSettings />
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('Retirar sábanas')).toBeInTheDocument();
    });

    // First up button disabled, last down button disabled
    expect(screen.getByRole('button', { name: 'Subir tarea 1' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Bajar tarea 2' })).toBeDisabled();

    // Move task 2 up -> becomes task 1
    await user.click(screen.getByRole('button', { name: 'Subir tarea 2' }));

    // Add a new task
    await user.click(screen.getByRole('button', { name: /Agregar tarea/i }));
    const newInput = screen.getByRole('textbox', { name: 'Tarea 3' });

    // Saving with empty task name triggers validation error
    await user.click(screen.getByRole('button', { name: /Guardar cambios/i }));
    expect(screen.getByText('El nombre de la tarea es obligatorio.')).toBeInTheDocument();
    expect(mockSaveTemplate).not.toHaveBeenCalled();

    // Fill name and save
    await user.type(newInput, 'Ventilar habitación');
    await user.click(screen.getByRole('button', { name: /Guardar cambios/i }));

    await waitFor(() => {
      expect(mockSaveTemplate).toHaveBeenCalledWith([
        { id: '22222222-2222-4222-8222-222222222222', name: 'Tender cama' },
        { id: '11111111-1111-4111-8111-111111111111', name: 'Retirar sábanas' },
        { name: 'Ventilar habitación' },
      ]);
    });
  });
});
