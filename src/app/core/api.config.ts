import { InjectionToken } from '@angular/core';

/** URL base de la API REST (json-server). Se puede sobrescribir en app.config.ts. */
export const API_URL = new InjectionToken<string>('API_URL', {
  providedIn: 'root',
  factory: () => 'http://localhost:3000',
});
