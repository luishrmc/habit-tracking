export function getTodayNoon() {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12, 0, 0);
}

export function toDateKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

export function addDays(dateObj, days) {
    const copy = new Date(dateObj.getTime());
    copy.setDate(copy.getDate() + days);
    return copy;
}

export function getWeekDays(weekOffset = 0) {
    const today = getTodayNoon();
    const dayOfWeek = today.getDay();
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = addDays(today, diffToMonday + weekOffset * 7);
    const days = [];
    for (let i = 0; i < 7; i++) {
        days.push(addDays(monday, i));
    }
    return days;
}
