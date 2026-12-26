import { useEffect, useRef, useState } from 'react';
import { Alert, PrimaryButton, SecondaryButton, Select, TextField } from '../../../components/ui';
import { getInventory, updateInventory } from '../../../services/api';
import { planningUnitLabel } from '../../../../../shared/shoppingEntryOptions.mjs';

function ProductSelect({ products, value, onChange }) {
  return (
    <Select label="מוצר בקטלוג" value={value} onValueChange={onChange}>
      <option value="">ללא התאמה</option>
      {products.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name} · {p.category}
        </option>
      ))}
    </Select>
  );
}
function PendingLine({ line, products, save, busy }) {
  const [id, setId] = useState(line.product_id ?? '');
  const product = products.find((p) => p.id === id);
  // An entered stock quantity belongs to exactly one product and one unit.
  return (
    <PendingLineForm
      key={id + ':' + product?.stock_unit}
      {...{ line, products, product, id, setId, save, busy }}
    />
  );
}

function PendingLineForm({ line, products, product, id, setId, save, busy }) {
  const [quantity, setQuantity] = useState('');
  const canSubmit = !busy && product?.stock_unit && Number(quantity) > 0;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!canSubmit) return;
        save('lines/' + line.line, {
          product_id: id,
          stock_quantity: quantity,
          stock_unit: product.stock_unit,
          source: line.source,
        });
      }}
    >
      <strong>{line.name}</strong> · {line.quantity} {planningUnitLabel(line.unit)}
      <ProductSelect products={products} value={id} onChange={setId} />
      <TextField
        label={'כמות שנרכשה ביחידת המלאי' + (product ? ' · ' + planningUnitLabel(product.stock_unit) : '')}
        type="number"
        step="0.001"
        min="0.001"
        required
        disabled={busy || !product}
        value={quantity}
        onValueChange={setQuantity}
      />
      <PrimaryButton type="submit" disabled={!canSubmit}>
        אישור השורה
      </PrimaryButton>
    </form>
  );
}
const emptyLine = () => ({ name: '', catalog_item_id: '', quantity: '1', unit: 'unit' });
function LateReceipt({ purchaseDate, products, save, busy }) {
  const [merchant, setMerchant] = useState(''),
    [number, setNumber] = useState('');
  const [date, setDate] = useState(purchaseDate),
    [lines, setLines] = useState([emptyLine()]);
  function change(index, fields) {
    setLines((old) => old.map((line, i) => (i === index ? { ...line, ...fields } : line)));
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save('receipt', {
          reviewed: true,
          merchant,
          receipt_number: number,
          purchase_date: date,
          lines: lines.map(({ name, catalog_item_id, quantity, unit }) => ({
            name, catalog_item_id: catalog_item_id || null, quantity, unit,
          })),
        });
      }}
    >
      <p>יש להזין את כל שורות הקבלה. אישור הקבלה יעדכן את ההפרש לעומת הקנייה הידנית.</p>
      <TextField label="שם החנות בקבלה" required value={merchant} onValueChange={setMerchant} />
      <TextField label="מספר קבלה" required value={number} onValueChange={setNumber} />
      <TextField label="תאריך הקבלה" type="date" required value={date} onValueChange={setDate} />
      {lines.map((line, i) => (
        <fieldset key={i}>
          <legend>שורה {i + 1}</legend>
          <ProductSelect
            products={products}
            value={line.catalog_item_id}
            onChange={(id) => {
              const p = products.find((row) => row.id === id);
              // A catalog match supplies defaults only. Quantity and unit describe one receipt measurement.
              change(i, {
                catalog_item_id: id,
                name: p && !line.nameEdited ? p.name : line.name,
                unit: p && !line.measureEdited ? p.stock_unit : line.unit,
              });
            }}
          />
          <TextField
            label="שם בקבלה"
            required
            value={line.name}
            onValueChange={(name) => change(i, { name, nameEdited: true })}
          />
          <TextField
            label="כמות בקבלה"
            required
            type="number"
            min="0.001"
            step="0.001"
            value={line.quantity}
            onValueChange={(quantity) => change(i, { quantity, measureEdited: true })}
          />
          <TextField
            label="יחידה בקבלה"
            required
            value={line.unit}
            onValueChange={(unit) => change(i, { unit, measureEdited: true })}
          />
          {lines.length > 1 && (
            <SecondaryButton type="button" onClick={() => setLines(lines.filter((_, n) => n !== i))}>
              הסרת שורה
            </SecondaryButton>
          )}
        </fieldset>
      ))}
      <SecondaryButton type="button" onClick={() => setLines([...lines, emptyLine()])}>
        הוספת שורה
      </SecondaryButton>
      <PrimaryButton type="submit" disabled={busy}>
        אישור קבלה לקנייה זו
      </PrimaryButton>
    </form>
  );
}

export default function PurchaseReview({ purchases, refresh, refreshing, refreshVersion }) {
  const [selected, setSelected] = useState(
      () => new URLSearchParams(window.location.search).get('purchase') || '',
    ),
    [catalog, setCatalog] = useState(null),
    [error, setError] = useState(''),
    [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const busy = saving || refreshing;
  const products = catalog?.selected === selected ? catalog.rows : [];
  const catalogReady = catalog?.selected === selected && catalog.refreshVersion === refreshVersion;
  const purchase = purchases.find((p) => p.list_id === selected);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    getInventory({ status: 'all' }, controller.signal)
      .then((r) => {
        if (!controller.signal.aborted) setCatalog({ selected, refreshVersion, rows: r.data.rows });
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('טעינת המוצרים נכשלה.');
      });
    return () => controller.abort();
  }, [selected, refreshVersion]);
  async function save(path, body) {
    if (busy || submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setError('');
    try {
      await updateInventory('purchases/' + selected + '/' + path, body);
    } catch {
      setError('האישור נכשל. יש לבדוק את פרטי הקבלה ואת המלאי העדכני.');
    } finally {
      refresh();
      submitting.current = false;
      setSaving(false);
    }
  }
  const available = purchases.filter(
    (p) => p.pending?.length || (p.closed && p.basis === 'checkout' && !p.receipt_key),
  );
  if (!available.length && !purchase?.receipt_key) return null;
  const pending = available.reduce((sum, p) => sum + (p.pending?.length ?? 0), 0);
  return (
    <section className="inventory-purchases">
      <h2>קבלות ועדכוני מלאי</h2>
      {pending > 0 && <p role="status">{pending} שורות ממתינות להתאמה או להמרת יחידות</p>}
      <Select
        label="קנייה לעדכון"
        disabled={busy}
        value={available.some((p) => p.list_id === selected) ? selected : ''}
        onValueChange={(id) => {
          setSelected(id);
          setError('');
        }}
      >
        <option value="">בחירת קנייה</option>
        {available.map((p) => (
          <option key={p.list_id} value={p.list_id}>
            {p.title} · {p.purchase_date} · #{p.list_id}
            {p.pending?.length ? ' · ממתין' : ''}
          </option>
        ))}
      </Select>
      {purchase?.receipt_key && !purchase.pending?.length && <p role="status">הקבלה הותאמה למלאי הקנייה.</p>}
      {error && <Alert variant="error">{error}</Alert>}
      {purchase?.pending?.map((line) => (
        <PendingLine
          key={selected + ':' + line.source + ':' + line.line + ':' + line.product_id}
          {...{ line, products, save }}
          busy={busy || !catalogReady}
        />
      ))}
      {purchase?.closed && purchase.basis === 'checkout' && !purchase.receipt_key && (
        <details key={selected}>
          <summary>התאמת קבלה מאוחרת לקנייה</summary>
          <LateReceipt purchaseDate={purchase.purchase_date} {...{ products, save, busy }} />
        </details>
      )}
    </section>
  );
}
