import type { CSSProperties } from 'react';
import type { TopicKey } from '@/lib/ziwei/db-analysis';

const BRANCHES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

/** 北斗七星（天枢→摇光），坐标落在 0–100 的方框内 */
const DIPPER: [number, number][] = [
  [78, 30], [74, 48], [56, 52], [50, 38], [36, 34], [22, 26], [8, 30],
];

/**
 * 十二地支星盘底图：同心圆、十二等分线、地支字、散点星和北斗七星。
 * 纯装饰：线描、低透明度、不接收点击，读屏软件忽略。
 */
export function ZodiacRing({ size = 560, style }: { size?: number; style?: CSSProperties }) {
  const c = 100;
  const stars = Array.from({ length: 36 }, (_, i) => {
    // 固定的伪随机分布，避免服务器与浏览器渲染不一致
    const a = (i * 137.508 * Math.PI) / 180;
    const r = 18 + ((i * 53) % 70);
    return { x: c + Math.cos(a) * r, y: c + Math.sin(a) * r, s: i % 5 === 0 ? 0.9 : 0.45 };
  });
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 200 200"
      width={size}
      height={size}
      style={{ pointerEvents: 'none', color: 'var(--ac)', ...style }}
    >
      <g fill="none" stroke="currentColor" strokeWidth="0.35">
        <circle cx={c} cy={c} r="96" />
        <circle cx={c} cy={c} r="84" strokeDasharray="1 2" />
        <circle cx={c} cy={c} r="62" />
        <circle cx={c} cy={c} r="22" />
        {BRANCHES.map((_, i) => {
          const a = ((i * 30 - 90) * Math.PI) / 180;
          return (
            <line
              key={i}
              x1={c + Math.cos(a) * 22}
              y1={c + Math.sin(a) * 22}
              x2={c + Math.cos(a) * 84}
              y2={c + Math.sin(a) * 84}
            />
          );
        })}
      </g>
      <g fill="currentColor" fontSize="7" textAnchor="middle" dominantBaseline="central">
        {BRANCHES.map((b, i) => {
          const a = ((i * 30 + 15 - 90) * Math.PI) / 180;
          return (
            <text key={b} x={c + Math.cos(a) * 90} y={c + Math.sin(a) * 90}>
              {b}
            </text>
          );
        })}
      </g>
      <g fill="currentColor">
        {stars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.s} />
        ))}
      </g>
      <g transform="translate(62 70) scale(0.76)">
        <polyline
          points={DIPPER.map(p => p.join(',')).join(' ')}
          fill="none"
          stroke="currentColor"
          strokeWidth="0.5"
        />
        {DIPPER.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i === 0 ? 2 : 1.4} fill="currentColor" />
        ))}
      </g>
    </svg>
  );
}

/** 北斗七星小水印（面板角落用） */
export function DipperMark({ size = 120, style }: { size?: number; style?: CSSProperties }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 100 70"
      width={size}
      height={(size * 70) / 100}
      style={{ pointerEvents: 'none', color: 'var(--ac)', ...style }}
    >
      <polyline points={DIPPER.map(p => p.join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="1" />
      {DIPPER.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i === 0 ? 3.2 : 2.4} fill="currentColor" />
      ))}
    </svg>
  );
}

/** 13 个方面的线描小图标（24×24 视框，描边随文字颜色） */
const TOPIC_PATHS: Record<TopicKey, string> = {
  overview: 'M12 3l2.4 6.1L21 12l-6.6 2.9L12 21l-2.4-6.1L3 12l6.6-2.9z',
  personality: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.4 3.6-7 8-7s8 2.6 8 7',
  love: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  career: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  wealth: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5h5v5h-5z',
  health: 'M5 19C5 10 11 5 20 4c-1 9-6 15-15 15zM5 19l8-8',
  family: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5M14 15c3.6-.6 8 1.4 8 5',
  children: 'M12 21v-8M12 13c0-4-3-6-7-6 0 4 3 6 7 6zM12 11c0-3.5 2.5-5.5 6-5.5 0 3.5-2.5 5.5-6 5.5z',
  move: 'M3 11l18-7-7 18-2.5-8.5z',
  friends: 'M6 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM12 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM7.5 7.5l3.5 8.5M16.5 7.5L13 16M8.5 5.5h7',
  home: 'M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-5h4v5',
  spirit: 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z',
  parents: 'M12 21v-6M12 15c-4 0-7-2.5-7-6a7 7 0 0 1 14 0c0 3.5-3 6-7 6zM8 21h8',
};

export function TopicIcon({ topic, size = 13 }: { topic: TopicKey; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0 }}
    >
      <path d={TOPIC_PATHS[topic]} />
    </svg>
  );
}
