import { useRef, useState } from 'react';
import { adjustInventoryStock } from '../../../services/api';
import { planningUnitLabel } from '../../../../../shared/shoppingEntryOptions.mjs';
import { useUnsavedChanges } from '../hooks/useUnsavedChanges';
import { stepQuantity, checkStockResult, keepStockRetry, missingStockRoute, stockChangeProblem } from './stockQuantities';

const repeatWindowMs = 300;
const stepKey = (id, delta) => id + ':' + delta;

// Keep an uncertain command alive even if a filter removes the row during the request.
export default function useStockAdjustment(refresh, refreshing) {
  const sending = useRef(false);
  const blockedUntil = useRef(new Map());
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(null);
  const [notice, setNotice] = useState(null);
  const locked = busy || Boolean(retry) || refreshing;
  useUnsavedChanges(busy || Boolean(retry));

  async function send(command) {
    if (sending.current) return;
    const started = performance.now();
    sending.current = true;
    setBusy(true);
    setNotice(null);
    const { id, body, key, label } = command;
    try {
      const { data } = await adjustInventoryStock(id, body, key);
      checkStockResult(data, command);
      // Measure from the click. A fast refresh may already expose the next revision.
      blockedUntil.current.set(stepKey(id, body.delta), started + repeatWindowMs);
      setRetry(null);
      refresh();
    } catch (error) {
      const status = error.response?.status;
      const denied = status === 401 || status === 403;
      const problem = stockChangeProblem(error, 'adjust');
      if (keepStockRetry(error, retry)) {
        setRetry(command);
        setNotice({ id, text: label + ' · ' + (problem || 'לא התקבל אישור לעדכון. יש לנסות שוב באותו חשבון.') });
      } else {
        setRetry(null);
        const reason = problem || 'העדכון נדחה. יש לבדוק את המלאי ולנסות שוב.';
        setNotice({ id, text: label + ' · ' + reason });
        if (!denied && !missingStockRoute(error)) refresh();
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  function adjust(product, delta) {
    const result = stepQuantity(product.quantity, delta);
    if (locked || result === null) return;
    const { id, name, stock_unit, revision } = product;
    // Explicit retries call send directly with the original command and replay key.
    const now = performance.now();
    for (const [key, expires] of blockedUntil.current) {
      if (expires <= now) blockedUntil.current.delete(key);
    }
    if (blockedUntil.current.has(stepKey(id, delta))) return;
    send({
      id, result, key: crypto.randomUUID(), body: { delta, stock_unit, revision },
      label: name + ' · ' + (delta === 1 ? 'הוספת ' : 'הפחתת ') + '1 ' + planningUnitLabel(stock_unit),
    });
  }

  return { adjust, locked, notice, retry: retry && !busy ? () => send(retry) : null };
}
