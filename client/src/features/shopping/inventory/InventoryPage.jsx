import { useContext, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, PrimaryButton, SecondaryButton, Select, TextField } from '../../../components/ui';
import { PageHeaderContext } from '../../../context/PageHeaderContext';
import { getInventory, updateInventory } from '../../../services/api';
import { planningUnitLabel } from '../../../../../shared/shoppingEntryOptions.mjs';
import PurchaseReview from './PurchaseReview';
import './inventory.css';

function InventoryRow({ product, refresh }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await updateInventory('products/' + product.id, {
        quantity: draft.quantity,
        revision: draft.revision,
        stock_unit: draft.unit,
      });
      setDraft(null);
      refresh();
    } catch (e) {
      setError(
        e.response?.status === 409
          ? 'המלאי השתנה. יש לבטל את העריכה ולבדוק את הכמות העדכנית.'
          : 'שמירת הספירה נכשלה. יש לבדוק את הכמות ולנסות שוב.',
      );
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <tr>
      <th scope="row">{product.name}</th>
      <td className="inventory-category">{product.category}</td>
      <td>
        {product.quantity === null
          ? 'לא הוגדרה כמות'
          : Number(product.quantity) === 0
            ? '0 · אזל מהמלאי'
            : product.quantity}
      </td>
      <td>{planningUnitLabel(product.stock_unit)}</td>
      <td>
        {draft ? (
          <form onSubmit={save} className="inventory-edit">
            <TextField
              label={'כמות שנספרה · ' + product.name}
              type="number"
              min="0"
              step="0.001"
              required
              autoFocus
              value={draft.quantity}
              onValueChange={(quantity) => setDraft({ ...draft, quantity })}
            />
            <PrimaryButton type="submit" disabled={busy}>
              שמירה
            </PrimaryButton>
            <SecondaryButton
              type="button"
              disabled={busy}
              onClick={() => {
                setDraft(null);
                setError('');
              }}
            >
              ביטול
            </SecondaryButton>
            {error && <Alert variant="error">{error}</Alert>}
          </form>
        ) : (
          <SecondaryButton
            onClick={() => {
              setError('');
              setDraft({
                unit: product.stock_unit,
                revision: product.revision,
                quantity: product.quantity ?? '',
              });
            }}
          >
            עדכון כמות
          </SecondaryButton>
        )}
      </td>
    </tr>
  );
}

export default function InventoryPage() {
  const { setPageHeader } = useContext(PageHeaderContext);
  const [q, setQ] = useState(''),
    [type, setType] = useState(''),
    [category, setCategory] = useState(''),
    [status, setStatus] = useState('');
  const [data, setData] = useState(null),
    [error, setError] = useState(false),
    [version, setVersion] = useState(0);
  const refresh = () => setVersion((n) => n + 1);
  useEffect(() => {
    setPageHeader({ title: 'מלאי ביתי', subtitle: 'כמויות המוצרים בבית' });
  }, [setPageHeader]);
  useEffect(() => {
    const controller = new AbortController();
    getInventory({ q, type, category, status: status || undefined }, controller.signal)
      .then((response) => {
        if (!controller.signal.aborted) {
          setData({ ...response.data, version });
          setError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [q, type, category, status, version]);
  return (
    <section className="household-inventory" dir="rtl" aria-label="מלאי ביתי">
      <Link to="/shopping">חזרה לרשימות הקניות</Link>
      <div className="inventory-filters">
        <TextField label="חיפוש מוצר" value={q} onValueChange={setQ} />
        <Select label="סוג רשימה" value={type} onValueChange={setType}>
          <option value="">כל הסוגים</option>
          {data?.types.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
        <Select label="קטגוריה" value={category} onValueChange={setCategory}>
          <option value="">כל הקטגוריות</option>
          {data?.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </Select>
        <Select label="מצב מלאי" value={status} onValueChange={setStatus}>
          <option value="">{q.trim() ? 'כל תוצאות החיפוש' : 'כמות שהוגדרה'}</option>
          <option value="available">במלאי</option>
          <option value="zero">אזל מהמלאי</option>
          <option value="unset">לא הוגדרה כמות</option>
          <option value="all">כל המוצרים</option>
        </Select>
      </div>
      {error ? (
        <Alert variant="error">
          טעינת המלאי נכשלה. <SecondaryButton onClick={refresh}>ניסיון נוסף</SecondaryButton>
        </Alert>
      ) : !data ? (
        <p role="status">טוען מלאי…</p>
      ) : (
        <>
          {data.rows.length ? (
            <table className="inventory-table">
              <thead>
                <tr>
                  {['מוצר', 'קטגוריה', 'כמות', 'יחידת מלאי', 'פעולות'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((p) => (
                  <InventoryRow key={p.id} product={p} refresh={refresh} />
                ))}
              </tbody>
            </table>
          ) : (
            <p role="status">
              {data.types.length
                ? 'אין מוצרים בתצוגה זו. אפשר לחפש מוצר או לשנות את המסננים.'
                : 'כדי להציג מוצרים, יש להפעיל ניהול מלאי בסוגי הרשימות בהגדרות הקניות.'}
            </p>
          )}
          <PurchaseReview
            purchases={data.purchases}
            refresh={refresh}
            refreshing={data.version !== version}
            refreshVersion={data.version}
          />
        </>
      )}
    </section>
  );
}
