import { http } from '../../../api/httpClient';
import type { HotelConfig, TimeOption } from '../rooms.api.types';

export const configApi = {
  getConfig: (signal?: AbortSignal) => http.get<HotelConfig>('/api/config', { signal }),
  getRentalTimeOptions: async (signal?: AbortSignal): Promise<TimeOption[]> => {
    const cfg = await http.get<HotelConfig>('/api/config', { signal });
    return cfg.rentalTimeOptions;
  },
  getExtendTimeOptions: async (signal?: AbortSignal): Promise<TimeOption[]> => {
    const cfg = await http.get<HotelConfig>('/api/config', { signal });
    return cfg.extendTimeOptions;
  },
};
