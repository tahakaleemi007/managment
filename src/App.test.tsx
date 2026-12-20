import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/App';

vi.mock('@/lib/codeRenderer', () => ({
  renderCodeToCanvas: vi.fn().mockResolvedValue(undefined),
  renderCodeToSvgString: vi.fn().mockResolvedValue('<svg></svg>'),
  canvasToPngBlob: vi.fn().mockResolvedValue(new Blob()),
  exportCodeFile: vi.fn().mockResolvedValue(undefined),
}));

describe('Barcode Studio App', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('toggles Light/Dark theme and navigates between Scanner, Generator, History, and Settings', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: /Code Scanner/i })).toBeInTheDocument();

    const themeBtn = screen.getByRole('button', { name: /Switch to dark theme/i });
    fireEvent.click(themeBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');

    fireEvent.click(screen.getAllByRole('button', { name: /Products/i })[0]!);
    expect(screen.getByRole('heading', { name: /Products Inventory/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Generator/i })[0]!);
    expect(screen.getByRole('heading', { name: /Code Generator/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: /1D Barcode/i }));
    fireEvent.click(screen.getByRole('button', { name: 'EAN-13' }));
    expect(screen.getByText(/Auto check digit/i)).toBeInTheDocument();

    const valInput = screen.getByRole('textbox');
    fireEvent.change(valInput, { target: { value: '12345' } });
    expect(screen.getByRole('alert')).toHaveTextContent(/EAN-13 requires 12 digits/i);

    fireEvent.click(screen.getAllByRole('button', { name: /History/i })[0]!);
    expect(screen.getByRole('heading', { name: /History & Library/i })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Settings/i })[0]!);
    expect(screen.getByRole('heading', { name: /Settings/i })).toBeInTheDocument();
  });
});
