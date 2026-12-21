import { useImperativeHandle, useRef, useState } from 'react';
import { ArrowDownWideNarrow, ChevronDown, Search, X } from 'lucide-react';
import { compareMoney } from '../../../utils/money';

const filters = { all: 'הכול', over: 'בחריגה', outside: 'ללא הקצאה', missing: 'תכנון חסר' };
const sorts = { normal: 'סדר רגיל', name: 'לפי שם', spent: 'הוצאה גבוהה', ratio: 'ניצול גבוה', balance: 'יתרה נמוכה' };
const name = row => row.categoryName ?? row.categories?.name ?? 'ללא קטגוריה';
const order = {
  name: (a, b) => name(a).localeCompare(name(b), 'he'),
  spent: (a, b) => compareMoney(b.actual ?? b.actual_spent, a.actual ?? a.actual_spent),
  ratio: (a, b) => b.percent - a.percent,
  balance: (a, b) => compareMoney(a.remaining, b.remaining),
};

// Only the visible lists change. Editors and commands still receive the original
// row objects and the complete, unfiltered month from BudgetPage.
export function CategoryBrowser({ ref, rows, outside, missing, editingId, renderOutside, children }) {
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('normal');
  const [searchOpen, setSearchOpen] = useState(false);
  const heading = useRef(null);
  const input = useRef(null);

  function show(next) {
    setFilter(next);
    setSearch('');
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'start' });
  }
  useImperativeHandle(ref, () => ({ show }));

  if (!rows.length && !outside.length) return null;
  const ids = new Set(missing.map(item => String(item.category)));
  const groups = {
    all: rows,
    over: rows.filter(row => row.isDeficit),
    missing: rows.filter(row => ids.has(String(row.category_id))),
    outside: [],
  };
  const query = search.trim().toLocaleLowerCase();
  const matches = row => name(row).toLocaleLowerCase().includes(query);
  const visible = groups[filter].filter(matches);
  const other = filter === 'all' || filter === 'outside' ? outside.filter(matches) : [];
  if (order[sort]) visible.sort(order[sort]);
  if (sort === 'name' || sort === 'spent') other.sort(order[sort]);
  const count = visible.length + other.length;
  const editor = rows.find(row => row.id === editingId);
  // Keep an in-progress draft reachable even when its row no longer matches.
  const pinned = editor && !visible.includes(editor);
  if (pinned) visible.unshift(editor);

  return <section id="budget-category-allocations" className="monthly-categories" tabIndex={-1} aria-label="הקצאות לפי קטגוריה">
    <div className="monthly-heading">
      <h2 ref={heading} tabIndex={-1}>הוצאות לפי קטגוריה</h2>
      <button className="monthly-search-toggle" type="button" aria-label="פתיחת חיפוש" aria-expanded={searchOpen}
        aria-controls="budget-search" onClick={() => {
          setSearchOpen(!searchOpen);
          if (!searchOpen) requestAnimationFrame(() => input.current?.focus());
          else setSearch('');
        }}><Search size={17} /></button>
      <label className="monthly-search" data-open={searchOpen}>
        <Search size={16} />
        <input id="budget-search" ref={input} type="search" value={search} autoComplete="off" placeholder="חיפוש קטגוריה"
          aria-label="חיפוש קטגוריה" onChange={event => setSearch(event.target.value)} />
      </label>
      <label className="monthly-sort" data-active={sort !== 'normal'}>
        <ArrowDownWideNarrow size={17} /><span>{sort === 'normal' ? 'מיון' : sorts[sort]}</span><ChevronDown size={14} />
        <select aria-label="מיון קטגוריות" value={sort} onChange={event => setSort(event.target.value)}>
          {Object.entries(sorts).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
    </div>
    <div className="monthly-filters" role="group" aria-label="סינון לפי מצב">
      {Object.entries(filters).map(([key, label]) => (
        <button key={key} type="button" data-filter={key} aria-pressed={filter === key} onClick={() => setFilter(key)}>
          {label}<span>{groups[key].length + (key === 'all' || key === 'outside' ? outside.length : 0)}</span>
        </button>
      ))}
    </div>
    <div role="status" className="u-sr-only">{filters[filter]} · {count} קטגוריות</div>
    {filter === 'missing' && ids.size > 0 && <p className="monthly-filter-note">
      חסר תיעוד של תכנון ההוצאות בקטגוריות הבאות. עד לבירור, סכום התכנון והמאזן הצפוי אינם זמינים.
    </p>}
    {pinned && <p className="monthly-filter-note">הקטגוריה שבעריכה נשארת מוצגת עד לסיום העריכה.</p>}
    {!count && <div className="monthly-empty">לא נמצאו קטגוריות מתאימות
      <button type="button" onClick={() => show('all')}><X size={15} />ניקוי סינון</button>
    </div>}
    {visible.length > 0 && children(visible)}
    {other.length > 0 && renderOutside(other)}
  </section>;
}
