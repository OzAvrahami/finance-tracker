import { useEffect, useRef, useState } from 'react';
import { Alert, PrimaryButton, SecondaryButton, Select, TextField } from '../../../components/ui';
import { addInventoryStock, getInventory, updateInventory } from '../../../services/api';
import { planningUnitLabel } from '../../../../../shared/shoppingEntryOptions.mjs';
import { checkStockResult, keepStockRetry, missingStockRoute, preview, stockChangeProblem } from './stockQuantities';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import StockQuantityField from './StockQuantityField';
import NewInventoryProduct from './NewInventoryProduct';

function StockForm({ product, save, locked }) {
  const [mode, setMode] = useState('');
  const [quantity, setQuantity] = useState('');
  const unit = planningUnitLabel(product.stock_unit);
  const result = preview(product, mode, quantity);
  const unknown = product.quantity === null;
  return (
    <form className="stock-entry-form" onSubmit={event => {
      event.preventDefault();
      if (!locked && result !== null) save(mode, quantity, result);
    }}>
      <p>
        <strong>{product.name}</strong> · מלאי נוכחי {unknown ? 'לא הוגדרה כמות' : product.quantity}
        {' · '}{unit}
      </p>
      {product.last_manual_count_at && (
        <small>ספירה אחרונה · <time dateTime={product.last_manual_count_at}>
          {new Date(product.last_manual_count_at).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' })}
        </time></small>
      )}
      {unknown && <Alert>לפני הוספה למלאי יש לרשום ספירה ראשונה. אפשר להזין גם אפס.</Alert>}
      <fieldset disabled={locked} className="stock-entry-actions">
        <legend>בחירת פעולה</legend>
        <label>
          <input type="radio" name="stock-operation" checked={mode === 'add'} disabled={unknown}
            onChange={() => setMode('add')} /> הוספה למלאי
        </label>
        <label>
          <input type="radio" name="stock-operation" checked={mode === 'count'}
            onChange={() => setMode('count')} /> ספירה חדשה
        </label>
      </fieldset>
      {mode && <>
        <StockQuantityField product={product} mode={mode}
          label={(mode === 'add' ? 'כמות להוספה' : 'כמות שנספרה') + ' · ' + unit}
          value={quantity} onValueChange={setQuantity} disabled={locked}
          helperText={mode === 'add' ? 'כמות חיובית שתתווסף למלאי הקיים' : 'הספירה תחליף את הכמות הקיימת'} />
        <div className="stock-entry-actions">
          <output aria-live="polite">מלאי לאחר השמירה · {result === null ? '—' : result + ' ' + unit}</output>
          <PrimaryButton type="submit" disabled={locked || result === null}>
            {mode === 'add' ? 'שמירת ההוספה' : 'שמירת הספירה'}
          </PrimaryButton>
        </div>
      </>}
    </form>
  );
}

function EntryPanel({ refresh, version, close }) {
  const [catalog, setCatalog] = useState(null);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [creating, setCreating] = useState(false);
  const [saved, setSaved] = useState([]);
  const [notice, setNotice] = useState('');
  const [retry, setRetry] = useState(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const locked = busy || Boolean(retry);
  useUnsavedChanges(locked);

  useEffect(() => {
    if (locked || creating || catalog?.version === version) return;
    const controller = new AbortController();
    const { signal } = controller;
    getInventory({ status: 'all' }, signal)
      .then(({ data }) => {
        if (!signal.aborted) setCatalog({ ...data, version });
      })
      .catch(() => {
        if (!signal.aborted) setCatalog({ error: true, version });
      });
    return () => controller.abort();
  }, [version, catalog?.version, locked, creating]);

  const loading = !locked && !creating && catalog?.version !== version;
  const rows = catalog?.rows ?? [];
  const product = rows.find(row => row.id === selected);
  const matches = rows.filter(row => row.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  function select(id) {
    setSelected(id);
    setNotice('');
  }

  async function submit(mode, quantity, result) {
    if (saving.current || !product || loading) return;
    saving.current = true;
    setBusy(true);
    setNotice('');
    let command = retry;
    try {
      command ??= {
        mode, result, id: product.id, key: mode === 'add' ? crypto.randomUUID() : null,
        body: { quantity, stock_unit: product.stock_unit, revision: product.revision },
      };
      const { id, body, key } = command;
      if (command.mode === 'add') {
        const { data } = await addInventoryStock(id, body, key);
        checkStockResult(data, command);
      } else {
        await updateInventory('products/' + id, body);
      }
      const action = command.mode === 'add' ? 'הוספה' : 'ספירה';
      const summary = product.name + ' · ' + action + ' · ' + command.result + ' ' + planningUnitLabel(body.stock_unit);
      setSaved(entries => [summary, ...entries]);
      setRetry(null);
      setQuery('');
      setSelected('');
      refresh();
    } catch (error) {
      const status = error.response?.status;
      const problem = stockChangeProblem(error, command?.mode);
      if (command?.mode === 'add' && keepStockRetry(error, retry)) {
        setRetry(command);
        setNotice(problem || 'לא התקבל אישור להוספה. אפשר לנסות שוב את אותה בקשה ללא הוספה כפולה.');
      } else if (status === 401 || status === 403 || (command?.mode === 'add' && missingStockRoute(error))) {
        setNotice(problem);
      } else {
        setRetry(null);
        setNotice(problem || 'ההוספה למלאי נכשלה. יש לבדוק את המלאי ולנסות שוב.');
        refresh();
      }
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="stock-entry" aria-label="הוספת מלאי ידנית">
      <div className="stock-entry-actions">
        <h2>הוספת מלאי ידנית</h2>
        {!creating && <SecondaryButton disabled={locked} onClick={close}>סיום</SecondaryButton>}
      </div>
      {notice && <Alert variant="warning" urgent>{notice}</Alert>}
      {retry && <PrimaryButton loading={busy} onClick={() => submit()}>ניסיון חוזר לאותה הוספה</PrimaryButton>}
      {loading ? <p role="status">טוען מוצרים…</p> : catalog.error ? (
        <Alert variant="error" urgent>
          טעינת המוצרים נכשלה. <SecondaryButton onClick={refresh}>רענון מוצרים</SecondaryButton>
        </Alert>
      ) : !catalog.types.length ? (
        <Alert>כדי להוסיף מלאי, יש להפעיל ניהול מלאי בסוגי הרשימות בהגדרות הקניות.</Alert>
      ) : creating ? (
        <NewInventoryProduct initialName={query.trim()} types={catalog.types}
          onCancel={() => setCreating(false)}
          onCreated={created => {
            setSaved(entries => [created.name + ' · נוצר בקטלוג', ...entries]);
            setCreating(false);
            setQuery('');
            select(created.id);
            refresh();
          }} />
      ) : (
        <>
          <div className="stock-entry-fields">
            <TextField label="חיפוש בכל מוצרי המלאי" autoFocus value={query} disabled={locked}
              onValueChange={text => { setQuery(text); select(''); }} />
            <Select label="מוצר לעדכון" value={product ? selected : ''} onValueChange={select}
              disabled={locked || !matches.length} placeholder={matches.length ? 'בחירת מוצר' : 'לא נמצאו מוצרים'}>
              {matches.map(row => (
                <option key={row.id} value={row.id}>{row.name} · {row.category}</option>
              ))}
            </Select>
            <SecondaryButton disabled={locked} onClick={() => { select(''); setCreating(true); }}>
              יצירת מוצר חדש
            </SecondaryButton>
          </div>
          {selected && !product && <Alert>המוצר אינו זמין במלאי. יש לבדוק את שיוך הקטגוריה בהגדרות הקניות.</Alert>}
          {product && <StockForm key={JSON.stringify([product.id, product.stock_unit, product.revision])}
            product={product} save={submit} locked={locked} />}
        </>
      )}
      {saved.length > 0 && <div aria-live="polite">
        <strong>נשמרו בהצלחה</strong>
        <ul>{saved.map((entry, index) => <li key={saved.length - index}>{entry}</li>)}</ul>
      </div>}
    </section>
  );
}

export default function ManualStockEntry({ refresh, version }) {
  const [open, setOpen] = useState(false);
  return open
    ? <EntryPanel refresh={refresh} version={version} close={() => setOpen(false)} />
    : <PrimaryButton className="stock-entry-open" onClick={() => setOpen(true)}>הוספת מלאי ידנית</PrimaryButton>;
}
