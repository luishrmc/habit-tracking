export const HABIT_ICONS = [
    { emoji: '📖', label: 'Reading' },
    { emoji: '💻', label: 'Deep Work' },
    { emoji: '💧', label: 'Hydration' },
    { emoji: '🏋️', label: 'Strength' },
    { emoji: '🏃', label: 'Running' },
    { emoji: '🧘', label: 'Mindfulness' },
    { emoji: '🌙', label: 'Sleep' },
    { emoji: '📵', label: 'Screen-Time' },
    { emoji: '✍️', label: 'Writing' },
    { emoji: '🎓', label: 'Study' },
    { emoji: '🥗', label: 'Nutrition' },
    { emoji: '💰', label: 'Finance' },
    { emoji: '🚶', label: 'Walking' },
    { emoji: '🚴', label: 'Cycling' },
    { emoji: '🎸', label: 'Music' },
    { emoji: '🎨', label: 'Creative' },
    { emoji: '🧹', label: 'Cleaning' },
    { emoji: '💊', label: 'Vitamins' },
    { emoji: '☕', label: 'Caffeine' },
    { emoji: '🗣️', label: 'Languages' },
    { emoji: '🌿', label: 'Outdoors' },
    { emoji: '🎯', label: 'Focus Goal' },
    { emoji: '🤝', label: 'Social' },
    { emoji: '📓', label: 'Journaling' }
];

export const EMOJI_OPTIONS = HABIT_ICONS.map(item => item.emoji);

export const CATEGORIES = [
    { id: 'Health', label: 'Health & Fitness' },
    { id: 'Mindset', label: 'Mindset' },
    { id: 'Growth', label: 'Learning & Growth' }
];

export const TIME_SLOT_ORDER = ['morning', 'afternoon', 'evening', 'anytime'];

export const TIME_SLOT_META = {
    morning: { label: 'Morning', icon: 'sunrise' },
    afternoon: { label: 'Afternoon', icon: 'sun' },
    evening: { label: 'Evening', icon: 'moon' },
    anytime: { label: 'Anytime', icon: 'clock' }
};

export const COLOR_PALETTES = {
    indigo:  { name: 'Indigo',  bg: 'bg-indigo-500',  soft: 'bg-indigo-500/15',  border: 'border-indigo-500',  hex: '#6366f1', token: 'var(--orbit-accent-indigo)' },
    emerald: { name: 'Emerald', bg: 'bg-emerald-500', soft: 'bg-emerald-500/15', border: 'border-emerald-500', hex: '#10b981', token: 'var(--orbit-accent-emerald)' },
    amber:   { name: 'Amber',   bg: 'bg-amber-500',   soft: 'bg-amber-500/15',   border: 'border-amber-500',   hex: '#f59e0b', token: 'var(--orbit-accent-amber)' },
    sky:     { name: 'Sky',     bg: 'bg-sky-500',     soft: 'bg-sky-500/15',     border: 'border-sky-500',     hex: '#0ea5e9', token: 'var(--orbit-accent-sky)' },
    rose:    { name: 'Rose',    bg: 'bg-rose-500',    soft: 'bg-rose-500/15',    border: 'border-rose-500',    hex: '#f43f5e', token: 'var(--orbit-accent-rose)' },
    teal:    { name: 'Teal',    bg: 'bg-teal-500',    soft: 'bg-teal-500/15',    border: 'border-teal-500',    hex: '#14b8a6', token: 'var(--orbit-accent-teal)' },
    coral:   { name: 'Coral',   bg: 'bg-orange-500',  soft: 'bg-orange-500/15',  border: 'border-orange-500',  hex: '#f97316', token: 'var(--orbit-accent-coral)' },
    violet:  { name: 'Violet',  bg: 'bg-violet-500',  soft: 'bg-violet-500/15',  border: 'border-violet-500',  hex: '#8b5cf6', token: 'var(--orbit-accent-violet)' },
    cyan:    { name: 'Cyan',    bg: 'bg-cyan-500',    soft: 'bg-cyan-500/15',    border: 'border-cyan-500',    hex: '#06b6d4', token: 'var(--orbit-accent-cyan)' },
    lime:    { name: 'Lime',    bg: 'bg-lime-500',    soft: 'bg-lime-500/15',    border: 'border-lime-500',    hex: '#84cc16', token: 'var(--orbit-accent-lime)' },
    fuchsia: { name: 'Fuchsia', bg: 'bg-fuchsia-500', soft: 'bg-fuchsia-500/15', border: 'border-fuchsia-500', hex: '#d946ef', token: 'var(--orbit-accent-fuchsia)' },
    pink:    { name: 'Pink',    bg: 'bg-pink-500',    soft: 'bg-pink-500/15',    border: 'border-pink-500',    hex: '#ec4899', token: 'var(--orbit-accent-pink)' }
};
