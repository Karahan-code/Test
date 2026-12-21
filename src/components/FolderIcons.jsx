import { IconFolder, IconFolderOpen } from './Icons';

/**
 * Curated 24 Lucide-style icons for custom folder appearance across the entire app
 * (Sidebar tree, Dashboard cards/tiles/list/details, Breadcrumbs, FolderPicker, Statistics).
 */
export const FOLDER_ICONS = [
  { id: 'folder', labelEn: 'Folder', labelTr: 'Klasör' },
  { id: 'book-open', labelEn: 'Book', labelTr: 'Kitap' },
  { id: 'graduation-cap', labelEn: 'Education', labelTr: 'Eğitim' },
  { id: 'code-2', labelEn: 'Code', labelTr: 'Kodlama' },
  { id: 'terminal', labelEn: 'Terminal', labelTr: 'Terminal' },
  { id: 'cpu', labelEn: 'Hardware', labelTr: 'Donanım' },
  { id: 'globe', labelEn: 'Web / World', labelTr: 'Web / Dünya' },
  { id: 'landmark', labelEn: 'History / Civics', labelTr: 'Tarih' },
  { id: 'scroll-text', labelEn: 'Literature', labelTr: 'Edebiyat' },
  { id: 'languages', labelEn: 'Languages', labelTr: 'Dil' },
  { id: 'calculator', labelEn: 'Math', labelTr: 'Matematik' },
  { id: 'flask-conical', labelEn: 'Chemistry', labelTr: 'Kimya' },
  { id: 'atom', labelEn: 'Physics / Science', labelTr: 'Fen / Fizik' },
  { id: 'scale', labelEn: 'Law', labelTr: 'Hukuk' },
  { id: 'briefcase', labelEn: 'Business', labelTr: 'İşletme' },
  { id: 'layers', labelEn: 'Design / Systems', labelTr: 'Sistemler' },
  { id: 'brain', labelEn: 'Psychology / AI', labelTr: 'Zihin / YZ' },
  { id: 'shield', labelEn: 'Security', labelTr: 'Güvenlik' },
  { id: 'file-text', labelEn: 'Documents', labelTr: 'Belgeler' },
  { id: 'pen-tool', labelEn: 'Art / Writing', labelTr: 'Tasarım' },
  { id: 'bar-chart-3', labelEn: 'Economics / Stats', labelTr: 'Ekonomi / İstatistik' },
  { id: 'compass', labelEn: 'Geography', labelTr: 'Coğrafya' },
  { id: 'clock', labelEn: 'Practice / Timed', labelTr: 'Zamanlı Deneme' },
  { id: 'star', labelEn: 'Important', labelTr: 'Önemli' },
];

const ICON_PATHS = {
  'book-open': (
    <>
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </>
  ),
  'graduation-cap': (
    <>
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
      <path d="M6 12v5c0 2 2.7 3 6 3s6-1 6-3v-5" />
    </>
  ),
  'code-2': (
    <>
      <path d="m18 16 4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16" />
    </>
  ),
  terminal: (
    <>
      <polyline points="4 17 10 11 4 5" />
      <line x1="12" x2="20" y1="19" y2="19" />
    </>
  ),
  cpu: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <rect x="9" y="9" width="6" height="6" />
      <path d="M9 2v2M15 2v2M9 20v2M15 20v2M20 9h2M20 14h2M2 9h2M2 14h2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M2.5 12h19M12 2.5a14.5 14.5 0 0 1 0 19M12 2.5a14.5 14.5 0 0 0 0 19" />
    </>
  ),
  landmark: (
    <>
      <line x1="3" x2="21" y1="21" y2="21" />
      <line x1="6" x2="6" y1="18" y2="11" />
      <line x1="10" x2="10" y1="18" y2="11" />
      <line x1="14" x2="14" y1="18" y2="11" />
      <line x1="18" x2="18" y1="18" y2="11" />
      <polygon points="12 3 20 8 4 8" />
    </>
  ),
  'scroll-text': (
    <>
      <path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4" />
      <path d="M19 17V5a2 2 0 0 0-2-2H4" />
      <path d="M15 8h-5M15 12h-5" />
    </>
  ),
  languages: (
    <>
      <path d="m5 8 6 6M4 14l6-6 2-3M2 5h12M7 2h1" />
      <path d="m22 22-5-10-5 10M14 18h6" />
    </>
  ),
  calculator: (
    <>
      <rect x="4" y="2" width="16" height="20" rx="2" />
      <line x1="8" x2="16" y1="6" y2="6" />
      <line x1="16" x2="16" y1="14" y2="18" />
      <path d="M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M8 18h.01M12 18h.01" />
    </>
  ),
  'flask-conical': (
    <>
      <path d="M10 2v7.31L4.72 19a2 2 0 0 0 1.72 3h11.12a2 2 0 0 0 1.72-3L14 9.31V2" />
      <path d="M8.5 2h7M7 16h10" />
    </>
  ),
  atom: (
    <>
      <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
      <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(45 12 12)" />
      <ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(-45 12 12)" />
    </>
  ),
  scale: (
    <>
      <path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" />
      <path d="M7 21h10M12 3v18M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" />
    </>
  ),
  briefcase: (
    <>
      <rect x="2" y="7" width="20" height="14" rx="2" />
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
    </>
  ),
  layers: (
    <>
      <polygon points="12 2 2 7 12 12 22 7 12 2" />
      <polyline points="2 17 12 22 22 17" />
      <polyline points="2 12 12 17 22 12" />
    </>
  ),
  brain: (
    <>
      <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 4.44-2.54Z" />
      <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-4.44-2.54Z" />
    </>
  ),
  shield: (
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  ),
  'file-text': (
    <>
      <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" x2="8" y1="13" y2="13" />
      <line x1="16" x2="8" y1="17" y2="17" />
      <line x1="10" x2="8" y1="9" y2="9" />
    </>
  ),
  'pen-tool': (
    <>
      <path d="m12 19 7-7 3 3-7 7-3-3z" />
      <path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
      <path d="m2 2 7.586 7.586" />
      <circle cx="11" cy="11" r="2" />
    </>
  ),
  'bar-chart-3': (
    <>
      <path d="M3 3v18h18" />
      <path d="M18 17V9M13 17V5M8 17v-3" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9.5" />
      <polyline points="12 6 12 12 16 14" />
    </>
  ),
  star: (
    <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
  ),
};

export function FolderIcon({ icon = 'folder', open = false, size = 18, className = '' }) {
  const key = icon && ICON_PATHS[icon] ? icon : 'folder';
  if (key === 'folder') {
    return open ? (
      <IconFolderOpen size={size} className={className} />
    ) : (
      <IconFolder size={size} className={className} />
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      {ICON_PATHS[key]}
    </svg>
  );
}
