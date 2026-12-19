import '@testing-library/jest-dom/vitest';
import { vi } from 'vitest';

if (!HTMLCanvasElement.prototype.getContext) {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
}
