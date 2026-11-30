'use client';
// Sun/moon button that switches between light and dark (see lib/client/theme.ts).
import { Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { applyTheme, currentTheme, type Theme } from '@/lib/client/theme';

export function ThemeToggle({ label = { dark: 'Switch to dark mode', light: 'Switch to light mode' } }: { label?: { dark: string; light: string } }) {
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => { setTheme(currentTheme()); }, []);
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  return (
    <button type="button" className="btn ghost icon theme-toggle" aria-label={label[next]} title={label[next]}
      onClick={() => { applyTheme(next); setTheme(next); }}>
      {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}
