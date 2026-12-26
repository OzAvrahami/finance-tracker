import { useEffect, useRef, useState } from 'react';
import { Alert, PrimaryButton, SecondaryButton, Select, TextField } from '../../../components/ui';
import { defaultPlanningUnit, planningUnits } from '../../../../../shared/shoppingEntryOptions.mjs';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { CatalogError } from '../services/catalogApi';
import { createHttpCatalogApi } from '../services/httpCatalogApi';

function mappedCategories(snapshot, types) {
  // Shopping includes an implicit neutral category. Inventory requires an explicit branch.
  const enabled = new Set(types.map(type => type.id));
  const scopes = snapshot.listTypes
    .filter(type => enabled.has(type.id) && type.manage_inventory !== false)
    .map(type => snapshot.visibility[type.id])
    .filter(scope => scope?.list_type_active);
  return snapshot.categories.filter(category => category.effective_active && scopes.some(scope =>
    scope.category_ids.includes(category.id) && category.path.some(node => scope.branch_ids.includes(node.id))
  ));
}

export default function NewInventoryProduct({ types, initialName, onCreated, onCancel }) {
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState('');
  const [unit, setUnit] = useState(defaultPlanningUnit);
  const [catalog, setCatalog] = useState(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState(null);
  const [retry, setRetry] = useState(null);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const locked = busy || Boolean(retry);
  useUnsavedChanges(locked || Boolean(name || category));

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function read() {
      try {
        const isolated = import.meta.env.DEV && import.meta.env.VITE_SHOPPING_ADMIN_INTEGRATION === '1';
        const api = createHttpCatalogApi({ mode: isolated ? 'isolated' : 'application' });
        const snapshot = await api.read(signal);
        if (!signal.aborted) setCatalog({ api, etag: snapshot.etag, categories: mappedCategories(snapshot, types) });
      } catch (failure) {
        if (!signal.aborted) setError(failure);
      }
    }
    read();
    return () => controller.abort();
  }, [types, version]);

  const stale = error?.code === 'shopping_revision_stale' || error?.code === 'shopping_category_unavailable';
  const valid = catalog?.categories.some(c => c.id === category) && name.trim() && !stale;
  async function create(event) {
    event.preventDefault();
    if (!valid || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError(null);
    let command = retry;
    try {
      command ??= await catalog.api.prepare('product.create', null, {
        name: name.trim(), category_id: category, default_unit: unit, default_price: null, is_active: true,
      }, catalog.etag);
      const product = await catalog.api.send(command);
      if (!product?.id) throw new CatalogError('shopping_network_unknown');
      onCreated(product);
    } catch (failure) {
      // Preparation only reads. A lost write response must reuse the original key and revision.
      const uncertain = failure.status === 408 || (failure.uncertain ?? true);
      const denied = failure.status === 401 || failure.status === 403;
      setRetry(command && (uncertain || (retry && denied)) ? command : null);
      setError(failure);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="stock-entry-form" onSubmit={create}>
      <strong>יצירת מוצר בקטלוג הקניות</strong>
      {!catalog && !error && <p role="status">טוען קטגוריות…</p>}
      {catalog && !catalog.categories.length && (
        <Alert>יש לשייך קטגוריה פעילה לסוג רשימה עם ניהול מלאי בהגדרות הקניות.</Alert>
      )}
      {catalog && catalog.categories.length > 0 && (
        <fieldset disabled={locked} className="stock-entry-fields">
          <TextField label="שם המוצר החדש" value={name} required onValueChange={setName} />
          <Select label="קטגוריה למוצר" value={category} required onValueChange={setCategory} placeholder="בחירת קטגוריה">
            {catalog.categories.map(c => (
              <option key={c.id} value={c.id}>{c.path.map(node => node.name).join(' / ')}</option>
            ))}
          </Select>
          <Select label="יחידת המלאי" value={unit} onValueChange={setUnit}>
            {planningUnits.map(u => <option key={u.value} value={u.value}>{u.label}</option>)}
          </Select>
        </fieldset>
      )}
      {error && <Alert variant="error" urgent>
        {retry && error.status !== 401 && error.status !== 403 ? 'לא התקבל אישור ליצירת המוצר. אפשר לנסות שוב את אותה בקשה.'
          : error instanceof CatalogError ? error.message : 'לא ניתן לגשת לקטלוג הקניות.'}
      </Alert>}
      <div className="stock-entry-actions">
        {error && (!catalog || stale) ? (
          <PrimaryButton type="button" onClick={() => {
            setCatalog(null);
            setCategory('');
            setError(null);
            setVersion(n => n + 1);
          }}>רענון הקטלוג</PrimaryButton>
        ) : (
          <PrimaryButton type="submit" loading={busy} disabled={!valid}>
            {retry ? 'ניסיון חוזר ליצירת המוצר' : 'יצירת המוצר ובחירתו'}
          </PrimaryButton>
        )}
        <SecondaryButton type="button" disabled={locked} onClick={onCancel}>ביטול</SecondaryButton>
      </div>
    </form>
  );
}
