import { roomsApi } from '../api/rooms.client';
export const getRooms = roomsApi.list;
export const getRoomVehicle = roomsApi.getVehicle;
export const updateRoomStatus = roomsApi.setStatus;
export const updateRoomCost = roomsApi.setCost;
export const updateRoomConfig = roomsApi.updateConfig;
export type { RoomWithSession } from '../api/rooms.client';
