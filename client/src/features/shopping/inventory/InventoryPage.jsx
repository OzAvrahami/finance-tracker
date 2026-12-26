import { useContext, useEffect, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus } from 'lucide-react';
import { Alert, IconButton, PrimaryButton, SecondaryButton, Select, TextField } from '../../../components/ui';
import { PageHeaderContext } from '../../../context/PageHeaderContext';
import { getInventory, updateInventory } from '../../../services/api';
import { planningUnitLabel } from '../../../../../shared/shoppingEntryOptions.mjs';
import ManualStockEntry from './ManualStockEntry';
import PurchaseReview from './PurchaseReview';
import { preview, stepQuantity, stockChangeProblem } from './stockQuantities';
import StockQuantityField from './StockQuantityField';
import useStockAdjustment from './useStockAdjustment';
import './inventory.css';

function AdjustmentNotice({ adjustment }) {
  return (
    <Alert variant="warning" urgent>
      {adjustment.notice.text}{' '}
      {adjustment.retry && <SecondaryButton onClick={adjustment.retry}>ניסיון חוזר לאותו עדכון</SecondaryButton>}
    </Alert>
  );
}

function InventoryQuantity({ product, adjustment, editing }) {
  const unit = planningUnitLabel(product.stock_unit);
  const { quantity } = product;
  const reasonId = useId();
  const tooLow = stepQuantity(quantity, -1) === null;
  const tooHigh = stepQuantity(quantity, 1) === null;
  function step(delta) {
    const unavailable = delta === 1 ? tooHigh : tooLow;
    const action = delta === 1 ? 'הוספת יחידה אחת' : 'הפחתת יחידה אחת';
    return (
      <IconButton
        type="button"
        size="touch"
        title={action + ' · ' + product.name + ' · ' + unit}
        disabled={adjustment.locked || unavailable}
        aria-describedby={unavailable ? reasonId : undefined}
        onClick={() => adjustment.adjust(product, delta)}
      >
        {delta === 1 ? <Plus size={18} aria-hidden="true" /> : <Minus size={18} aria-hidden="true" />}
      </IconButton>
    );
  }
  return (
    <div className="inventory-stock">
      {quantity === null ? <span>לא הוגדרה כמות</span> : editing ? (
        <bdi>{quantity}</bdi>
      ) : (
        <div className="inventory-stepper" dir="ltr">
          {step(-1)}
          <bdi aria-live="polite">{quantity}</bdi>
          {step(1)}
        </div>
      )}
      <span className="inventory-unit">{unit}</span>
      {quantity === null ? <small>יש לרשום ספירה ראשונה לפני שינוי המלאי.</small> : (
        <>
          {Number(quantity) === 0 && <small>אזל מהמלאי</small>}
          {!editing && (tooLow || tooHigh) && <small id={reasonId}>
            {tooLow ? 'נדרשת יחידה שלמה להפחתה.' : 'הוספת יחידה תחרוג מהכמות המרבית.'}
          </small>}
        </>
      )}
    </div>
  );
}

function InventoryRow({ product, refresh, adjustment }) {
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const stale = draft && (draft.stale || draft.revision !== product.revision || draft.unit !== product.stock_unit);
  const canSave = draft && !busy && !stale && preview(product, 'count', draft.quantity) !== null;
  async function save(event) {
    event.preventDefault();
    if (!canSave) return;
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
      if (e.response?.status === 409) setDraft({ ...draft, stale: true });
      else setError(stockChangeProblem(e, 'count'));
      refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <tr className={product.quantity?.length > 6 || draft || adjustment.notice?.id === product.id
      ? 'inventory-row-expanded' : undefined}>
      <th scope="row">{product.name}</th>
      <td className="inventory-category">{product.category}</td>
      <td>
        <InventoryQuantity product={product} adjustment={adjustment} editing={Boolean(draft)} />
      </td>
      <td>
        {draft ? (
          <form onSubmit={save} className="inventory-edit">
            <StockQuantityField
              product={product}
              mode="count"
              label={'כמות שנספרה · ' + product.name}
              type="number"
              min="0"
              step="any"
              disabled={busy || stale}
              helperText="הכפתורים משנים את הכמות ביחידה שלמה. אפשר להקליד עד שלוש ספרות אחרי הנקודה."
              autoFocus
              value={draft.quantity}
              onValueChange={(quantity) => {
                setError('');
                setDraft({ ...draft, quantity });
              }}
            />
            <PrimaryButton type="submit" disabled={!canSave}>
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
            {(stale || error) && <Alert variant="error" urgent>
              {stale ? 'המלאי השתנה. יש לבטל את העריכה ולבדוק את הכמות העדכנית.' : error}
            </Alert>}
          </form>
        ) : (
          <SecondaryButton
            disabled={adjustment.locked}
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
        {adjustment.notice?.id === product.id && <AdjustmentNotice adjustment={adjustment} />}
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
  const adjustment = useStockAdjustment(refresh, data?.version !== version);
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
      <ManualStockEntry refresh={refresh} version={version} />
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
      {adjustment.notice && (error || !data?.rows.some(row => row.id === adjustment.notice.id)) && (
        <AdjustmentNotice adjustment={adjustment} />
      )}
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
                  {['מוצר', 'קטגוריה', 'כמות · יחידת מלאי', 'פעולות'].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((p) => (
                  <InventoryRow key={p.id} product={p} refresh={refresh} adjustment={adjustment} />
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
