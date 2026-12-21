export type RoomStatus = 'DISPONIBLE' | 'OCUPADA' | 'POR ASEAR' | 'CERRADA';

export type Room = {
  id: string;
  number: number;
  name?: string;
  status: RoomStatus;
  cost: number; // costo base editable
  baseMinutes?: number; // tiempo base en minutos (por defecto 240)
};
