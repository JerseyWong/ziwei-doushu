'use client';
import { createContext, useContext, useEffect, useState } from 'react';

export type Theme = 'dark' | 'light';

const ThemeContext = createContext<{
  theme: Theme;
  toggle: () => void;
}>({ theme: 'dark', toggle: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  // 首次渲染必须与服务器一致（服务器不知道主题，按 dark 渲染），挂载后再按 <html data-theme>
  // （layout 里的内联脚本已从 localStorage 设好）切换。若首帧就读 data-theme，浅色用户的
  // 客户端首帧与服务器 HTML 不一致，React 不会修补内联 style，用 isDark 写死颜色的组件
  // （如 BirthForm）会停在深色。
  const [theme, setTheme] = useState<Theme>('dark');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const saved = localStorage.getItem('ziwei-theme');
    const attr = document.documentElement.getAttribute('data-theme');
    const t = saved === 'light' || saved === 'dark' ? saved : attr === 'light' ? 'light' : 'dark';
    setTheme(t);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    localStorage.setItem('ziwei-theme', theme);
  }, [theme, mounted]);

  const toggle = () => {
    const root = document.documentElement;
    root.classList.add('theme-transitioning');
    setTheme(t => t === 'dark' ? 'light' : 'dark');
    setTimeout(() => root.classList.remove('theme-transitioning'), 420);
  };

  return (
    <ThemeContext.Provider value={{ theme, toggle }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
