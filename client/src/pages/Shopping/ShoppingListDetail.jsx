import ShoppingQuickEntry from './ShoppingQuickEntry';
import { shopperCategoryLabel } from '../../features/shopping/presentation/shopperCategoryLabel';
import { workflowErrorMessage } from '../../features/shopping/services/workflowTransport';
import ShoppingUnitSelect from './ShoppingUnitSelect';
import { planningUnit, planningUnitLabel } from '../../../../shared/shoppingEntryOptions.mjs';
import ReceiptDuplicateWarning from "./ReceiptDuplicateWarning";
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  Info,
  Lock,
  Plus,
  Receipt,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import { PageHeaderContext } from '../../context/PageHeaderContext';
import {
  Alert,
  ConfirmDialog,
  Dialog,
  EmptyState,
  ErrorState,
  GlassCard,
  IconButton,
  MoneyAmount,
  NumberField,
  PrimaryButton,
  ProgressBar,
  SecondaryButton,
  Select,
  Skeleton,
  TechnicalValue,
  TextField,
  useToast,
} from '../../components/ui';
import {
  checkoutShoppingList,
  getShoppingReceiptDuplicates,
  getShoppingIntelligence,
  getCheckoutCandidates,
  getShoppingListById,
  removeShoppingListItem,
  toggleShoppingItemPurchased,
  updateShoppingList,
  updateShoppingListItem,
} from '../../services/api';
import { SHOPPING_STATUS } from './shoppingConstants';
import ShoppingListDialog from './ShoppingListDialog';
import ShoppingIntelligence from './ShoppingIntelligence';
import { safeShoppingLink } from './shoppingListFields';
import { formatCalendarDate } from '../../utils/calendarDate';

function ReceiptEntry({ listId }) {
  const [receipt, setReceipt] = useState(null);
  useEffect(() => {
    let active = true;
    getShoppingIntelligence(listId).then(({ data }) => {
      if (active) setReceipt(data.receipt);
    }).catch(() => { /* The page retries loading the receipt when opened. */ });
    return () => { active = false; };
  }, [listId]);
  return <div className="shopping-receipt-summary--compact">
    {receipt?.state === 'review' && <p>הסריקה מוכנה לבדיקה</p>}
    <a className="rr-entry" href={`/shopping/${listId}/receipt`}>{receipt?.extracted ? 'בדיקת קבלה' : 'קבלות'}</a>
  </div>;
}

const calculateStats = (items = []) => {
  const purchasedItems = items.filter((item) => item.is_purchased);
  const itemTotal = (item) => item.price_basis === 'line_discount' && item.final_total != null ? Number(item.final_total) : ((Number(item.quantity) || 1) * (Number(item.price) || 0));
  return {
    total: items.length,
    purchased: purchasedItems.length,
    estimatedCost: items.reduce((sum, item) => sum + itemTotal(item), 0),
    purchasedCost: purchasedItems.reduce((sum, item) => sum + itemTotal(item), 0),
  };
};

const getItemName = (item) => item.planned_name || item.shopping_catalog_items?.name || item.custom_name || 'פריט';

const ShoppingDetailSkeleton = ({ onBack }) => (
  <div className="shopping-detail shopping-detail--loading" role="status" aria-label="טעינת רשימת קניות">
    <span className="shopping-visually-hidden">טוען את פרטי רשימת הקניות</span>
    <GlassCard className="shopping-detail-header" padding="var(--ft-space-8)" aria-hidden="true">
      <div className="shopping-detail-heading">
        <IconButton type="button" size="touch" aria-label="חזרה לרשימות" onClick={onBack}>
          <ChevronRight size={18} aria-hidden="true" />
        </IconButton>
        <Skeleton height={54} width="48%" borderRadius="var(--ft-radius-md)" />
      </div>
      <div className="shopping-detail-kpis">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} height={72} borderRadius="var(--ft-radius-lg)" />
        ))}
      </div>
    </GlassCard>
    {Array.from({ length: 3 }, (_, index) => (
      <Skeleton key={index} height={142} borderRadius="var(--ft-radius-xl)" aria-hidden="true" />
    ))}
  </div>
);

const ShoppingItem = ({ item, editable, pending, onToggle, onRemove, onEdit }) => {
  const [editing,setEditing] = useState(false);
  const editTokens = useRef(item._mutation_tokens);
  const [editQuantity,setEditQuantity] = useState(String(item.quantity || 1));
  const [editUnit,setEditUnit] = useState(planningUnit(item.unit));
  const [editPrice,setEditPrice] = useState(item.price ?? '');
  const [saving,setSaving] = useState(false);
  const [editError,setEditError] = useState('');
  const [editName,setEditName] = useState(getItemName(item));
  const [editNotes,setEditNotes] = useState(item.notes || '');
  const name = getItemName(item);
  const quantity = item.quantity || 1;
  const unit = planningUnitLabel(item.unit);
  const hasPrice = item.price !== null && item.price !== undefined && item.price !== '';
  const total = (Number(item.quantity) || 1) * (Number(item.price) || 0);

  return (
    <article className={`shopping-item${item.is_purchased ? ' is-purchased' : ''}${editing ? ' is-editing' : ''}`} aria-label={name}>
      <div className="shopping-item__main">
        {editable ? (
          <button
            type="button"
            className="shopping-purchase-toggle"
            aria-label={item.is_purchased ? `סימון ${name} כטרם נקנה` : `סימון ${name} כנקנה`}
            aria-pressed={Boolean(item.is_purchased)}
            disabled={pending || saving}
            onClick={() => onToggle(item)}
          >
            {item.is_purchased && <Check size={17} aria-hidden="true" />}
          </button>
        ) : (
          <span className="shopping-purchase-state" aria-label={item.is_purchased ? 'נקנה' : 'לא נקנה'}>
            {item.is_purchased ? <Check size={16} aria-hidden="true" /> : <span aria-hidden="true">—</span>}
          </span>
        )}
        <div className="shopping-item__copy">
          <strong dir="auto">{name}</strong>
          {item.notes && <p dir="auto">{item.notes}</p>}
        </div>
      </div>

      {editable && <SecondaryButton aria-label={`עריכת ${name}`} disabled={pending || saving} onClick={()=>{
        editTokens.current = item._mutation_tokens;setEditName(getItemName(item)); setEditNotes(item.notes || ''); setEditQuantity(String(item.quantity || 1));
        setEditUnit(planningUnit(item.unit)); setEditPrice(item.price ?? ''); setEditing(!editing);
      }}>עריכה</SecondaryButton>}
      {editing && <form className="shopping-smart-grid" onSubmit={async e=>{e.preventDefault();if(saving)return;setSaving(true);setEditError('');try{await onEdit({...item,_mutation_tokens:editTokens.current},{planned_name:editName.trim(),notes:editNotes.trim() || null,quantity:editQuantity,unit:editUnit,unit_mode:'controlled',price:editPrice===''?null:editPrice});setEditing(false);}catch(error){setEditError(workflowErrorMessage(error, 'שמירת השינוי נכשלה. נסו שוב.'));}finally{setSaving(false);}}}>
       <TextField label="שם ברשימה" value={editName} onValueChange={setEditName} required maxLength={300} dir="auto" disabled={saving}
         helperText={item.catalog_item_id ? 'השם משתנה ברשימה זו בלבד; הפריט השמור והמיפויים נשארים.' : undefined}/>
       <TextField label="הערות ודרישות" value={editNotes} onValueChange={setEditNotes} maxLength={2000} dir="auto" disabled={saving}/>
       <NumberField label={`כמות: ${name}`} required min="0.001" max="10000" step="0.001" value={editQuantity} onValueChange={setEditQuantity} disabled={saving}/>
       <ShoppingUnitSelect label={`יחידה: ${name}`} value={editUnit} onValueChange={setEditUnit} disabled={saving}/>
       <NumberField label={`מחיר: ${name}`} min="0" max="100000000" step="0.01" value={editPrice} onValueChange={setEditPrice} disabled={saving}/>
       {editError && <Alert variant="error">{editError}</Alert>}
       <PrimaryButton type="submit" disabled={saving}>שמירת פריט</PrimaryButton>
       <SecondaryButton disabled={saving} onClick={()=>setEditing(false)}>ביטול עריכת פריט</SecondaryButton>
      </form>}
      <div className="shopping-item__figures">
        <span className="shopping-item__quantity">
          <TechnicalValue>{quantity}</TechnicalValue>
          <span dir="auto"> {unit}</span>
        </span>
        <span className="shopping-item__price">
          {hasPrice ? (
            <>
              <span className="shopping-item__unit-price">
                <MoneyAmount value={item.price} minimumFractionDigits={2} maximumFractionDigits={2} /> ליחידה
              </span>
              <MoneyAmount
                className="shopping-item__total"
                value={total}
                minimumFractionDigits={2}
                maximumFractionDigits={2}
              />
            </>
          ) : (
            null
          )}
        </span>
        {editable && (
          <IconButton
            type="button"
            size="touch"
            className="shopping-item-delete"
            aria-label={`הסרת ${name} מהרשימה`}
            disabled={pending || saving}
            onClick={(event) => onRemove(item, event)}
          >
            <Trash2 size={16} aria-hidden="true" />
          </IconButton>
        )}
      </div>
    </article>
  );
};

const ShoppingItemGroup = ({ group, editable, pendingItemId, onToggle, onRemove, onEdit }) => {
  const pendingItems = group.items.filter((item) => !item.is_purchased);
  const purchasedItems = group.items.filter((item) => item.is_purchased);

  const renderItems = (items) => items.map((item) => (
    <ShoppingItem
      key={item.id}
      item={item}
      editable={editable}
      pending={pendingItemId === item.id}
      onToggle={onToggle}
      onRemove={onRemove}
      onEdit={onEdit}
    />
  ));

  return (
    <GlassCard className="shopping-item-group" padding="var(--ft-space-5)" style={{boxShadow:'none'}}>
      <section aria-labelledby={`shopping-group-${group.key}`}>
        <div className="shopping-item-group__header">
          <span className="shopping-category-icon" aria-hidden="true">{group.icon || '🛒'}</span>
          <h3 id={`shopping-group-${group.key}`}>{group.name}</h3>
          <span>{pendingItems.length} לקנייה · {purchasedItems.length} נקנו</span>
        </div>
        {pendingItems.length > 0 && (
          <div className="shopping-item-subgroup">
            <h4>לקנייה</h4>
            <div className="shopping-item-list">{renderItems(pendingItems)}</div>
          </div>
        )}
        {purchasedItems.length > 0 && (
          <div className="shopping-item-subgroup shopping-item-subgroup--purchased">
            <h4>נקנו</h4>
            <div className="shopping-item-list">{renderItems(purchasedItems)}</div>
          </div>
        )}
      </section>
    </GlassCard>
  );
};

function ExpensePicker({ listId, selected, onSelect, pending }) {
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState(null);
  const current = result?.listId === listId && result.query === query && result.offset === offset ? result : null;
  const page = current?.page;
  const error = current?.error;
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      getCheckoutCandidates(listId, query, offset).then(({ data }) => { if (active) setResult({ listId, query, offset, page: data }); })
        .catch(() => { if (active) setResult({ listId, query, offset, error: true }); });
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [listId, query, offset]);
  return <div>
    <TextField label="חיפוש תנועה לפי תיאור, תאריך, סכום או אמצעי תשלום" value={query} disabled={pending}
      onValueChange={value => { setQuery(value); setOffset(0); onSelect(null); }} />
    {error ? <Alert variant="error">טעינת התנועות נכשלה. נסו לפתוח שוב את החיפוש.</Alert> : !page ? <p role="status">טוען תנועות…</p> :
      <Select label="תנועת הוצאה לקישור" value={selected?.transaction_id ?? ''} disabled={pending}
        onValueChange={value => onSelect(page.rows.find(row => row.transaction_id === value) ?? null)}>
        <option value="">{page.rows.length ? 'בחרו תנועה' : 'אין תנועות מתאימות'}</option>
        {page.rows.map(row => <option key={row.transaction_id} value={row.transaction_id}>
          {row.description || 'ללא תיאור'} · {row.transaction_date} · ₪{row.total_amount} · {row.payment_source || 'ללא אמצעי תשלום'} {row.last4}
        </option>)}
      </Select>}
    {selected && <p className="shopping-checkout-selection">
      <strong>{selected.description || 'ללא תיאור'}</strong><br />
      {formatCalendarDate(selected.transaction_date)} · <MoneyAmount value={selected.total_amount} /> · {selected.payment_source || 'ללא אמצעי תשלום'} {selected.last4}
    </p>}
    {offset > 0 && <SecondaryButton disabled={pending} onClick={() => {setOffset(offset - 30); onSelect(null);}}>הקודם</SecondaryButton>}
    {page?.has_more && <SecondaryButton disabled={pending} onClick={() => {setOffset(offset + 30); onSelect(null);}}>הבא</SecondaryButton>}
  </div>;
}

const CheckoutDialog = ({
  duplicates, duplicateReviewed, onDuplicateReview,
  open,
  list,
  stats,
  mode, onMode, selected, onSelect, pending, error,
  onClose,
  onConfirm,
  returnFocusRef,
}) => (
  <Dialog
    open={open}
    onClose={onClose}
    title="סגירת קנייה"
    description="אפשר לקשר את הקנייה להוצאה שכבר מופיעה בתנועות."
    size="md"
    className="shopping-dialog shopping-checkout-dialog"
    returnFocusRef={returnFocusRef}
    closeDisabled={pending}
    footer={(
      <>
        <SecondaryButton type="button" disabled={pending} onClick={() => onClose('cancelled')}>ביטול</SecondaryButton>
        <PrimaryButton type="button" disabled={!mode || (mode === 'linked' && !selected) || (duplicates.length > 0 && !duplicateReviewed)} loading={pending} loadingText="סוגר קנייה…" onClick={onConfirm}>
          <Receipt size={16} aria-hidden="true" />
          אישור סגירת הקנייה
        </PrimaryButton>
      </>
    )}
  >
    <div className="shopping-checkout-content">
      <ReceiptDuplicateWarning candidates={duplicates} checked={duplicateReviewed} onChange={onDuplicateReview} />
      {error && (
        <Alert variant="error" urgent title="סגירת הקנייה לא הושלמה">
          {error}
        </Alert>
      )}

      <div className="shopping-checkout-total">
        <div>
          <strong>סך הפריטים שנקנו</strong>
          <span>{stats.purchased} פריטים מתוך {stats.total}</span>
        </div>
        <MoneyAmount value={stats.purchasedCost} minimumFractionDigits={2} maximumFractionDigits={2} />
      </div>

      <fieldset className="shopping-checkout-choices" disabled={pending}><legend>אופן הסגירה</legend>
        {[['linked', 'סגירה וקישור לתנועה קיימת'], ['unlinked', 'סגירה ללא קישור']].map(([value, label]) =>
          <label key={value}><input type="radio" name="checkout-mode" checked={mode === value}
            onChange={() => { onMode(value); onSelect(null); }} />{label}</label>)}
      </fieldset>
      {mode === 'linked' && <ExpensePicker listId={list.id} selected={selected} onSelect={onSelect} pending={pending} />}
      <div className="shopping-readonly-note">
        <Lock size={16} aria-hidden="true" />
        אחרי הסגירה הרשימה עוברת למצב קריאה בלבד ולא ניתן לערוך את הפריטים שבה.
      </div>
      <span className="shopping-visually-hidden">הרשימה הנסגרת: {list?.title}</span>
    </div>
  </Dialog>
);

const ShoppingListDetail = ({ listId, listTypeName = '', onBack }) => {
  const { setPageHeader } = useContext(PageHeaderContext);
  const toast = useToast();
  const checkoutReturnFocusRef = useRef(null);
  const itemDeleteReturnFocusRef = useRef(null);
  const activateReturnFocusRef = useRef(null);
  const [list, setList] = useState(null);
  const [showEditList, setShowEditList] = useState(false);
  const editListReturnFocusRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const itemNameRef = useRef(null);
  const [pendingItemId, setPendingItemId] = useState(null);
  const [itemDeleteTarget, setItemDeleteTarget] = useState(null);
  const [showActivateConfirm, setShowActivateConfirm] = useState(false);
  const [activating, setActivating] = useState(false);
  const [checkoutDuplicates, setCheckoutDuplicates] = useState([]), [checkoutDuplicateReviewed, setCheckoutDuplicateReviewed] = useState(false);
  const [showCheckout, setShowCheckout] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [checkoutError, setCheckoutError] = useState(false);
  const [checkoutMode, setCheckoutMode] = useState('');
  const [selectedExpense, setSelectedExpense] = useState(null);
  const [mutationError, setMutationError] = useState('');

  const fetchList = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) setLoading(true);
    setLoadError(false);
    try {
      const response = await getShoppingListById(listId);
      const nextList = response.data || null;
      setList(nextList);
      return nextList;
    } catch {
      if (showLoading) setLoadError(true);
      return false;
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [listId]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const isEditable = list?.status === 'draft' || list?.status === 'active';

  const saveListDetails = async (payload) => {
    const response = await updateShoppingList(listId, payload, ...(list._mutation_tokens ? [list] : []));
    setList((current) => ({ ...current, ...response.data, shopping_list_items: current.shopping_list_items }));
    setShowEditList(false);
  };

  const openAddForm = useCallback(() => { itemNameRef.current?.focus(); }, []);

  useEffect(() => {
    setPageHeader({
      title: 'רשימות קניות',
      subtitle: list ? `פירוט הרשימה: ${list.title}` : 'פירוט רשימת קניות',
      primaryAction: list && isEditable ? {
        label: 'הוספת פריט',
        icon: Plus,
        onClick: openAddForm,
      } : undefined,
    });
  }, [isEditable, list, openAddForm, setPageHeader]);

  const items = useMemo(() => list?.shopping_list_items || [], [list]);
  const stats = useMemo(() => calculateStats(items), [items]);
  const confirmedPurchase = Array.isArray(list?.shopping_confirmed_purchases) ? list.shopping_confirmed_purchases[0] : list?.shopping_confirmed_purchases;
  const checkoutStats = confirmedPurchase ? calculateStats(confirmedPurchase.items.map(i=>({...i,is_purchased:true}))) : stats;
  const completionPercentage = stats.total > 0 ? Math.round((stats.purchased / stats.total) * 100) : 0;

  const groupedItems = useMemo(() => {
    const groups = new Map();
    items.forEach((item) => {
      const groupId = String(item.category_id ?? 'neutral');
      const name = shopperCategoryLabel({ ...item.shopping_catalog_categories, id: item.category_id }, 'כללי');
      if (!groups.has(groupId)) {
        groups.set(groupId, {
          key: String(item.category_id || name).replace(/\s+/g, '-'),
          name,
          icon: item.shopping_catalog_categories?.icon || '',
          items: [],
        });
      }
      groups.get(groupId).items.push(item);
    });
    return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  }, [items]);

  const handleToggle = async (item) => {
    if (pendingItemId !== null) return;
    setPendingItemId(item.id);
    setMutationError('');
    try {
      await toggleShoppingItemPurchased(listId, item.id, ...(item._mutation_tokens ? [item] : []));
      await fetchList({ showLoading: false });
    } catch (error) {
      setMutationError(workflowErrorMessage(error, `עדכון מצב הפריט „${getItemName(item)}“ נכשל. רעננו את הרשימה לבדיקת המצב.`));
    } finally {
      setPendingItemId(null);
    }
  };

  const requestRemoveItem = (item, event) => {
    itemDeleteReturnFocusRef.current = event.currentTarget;
    setItemDeleteTarget(item);
  };

  const confirmRemoveItem = async () => {
    await removeShoppingListItem(listId, itemDeleteTarget.id, ...(itemDeleteTarget._mutation_tokens ? [itemDeleteTarget] : []));
    await fetchList({ showLoading: false });
  };

  const requestActivation = (event) => {
    activateReturnFocusRef.current = event.currentTarget;
    setShowActivateConfirm(true);
  };

  const confirmActivation = async () => {
    if (activating) return false;
    setActivating(true);
    setMutationError('');
    try {
      await updateShoppingList(listId, { status: 'active' }, ...(list._mutation_tokens ? [list] : []));
      await fetchList({ showLoading: false });
      return true;
    } catch {
      throw new Error('activation failed');
    } finally {
      setActivating(false);
    }
  };

  const openCheckout = async (event) => {
    if (checkoutLoading) return;
    checkoutReturnFocusRef.current = event.currentTarget;
    setCheckoutLoading(true);
    setMutationError('');
    setCheckoutError(false);
    try {
      const duplicatesResponse = await getShoppingReceiptDuplicates(listId);
      setCheckoutMode('');
      setSelectedExpense(null);
      setCheckoutDuplicates(duplicatesResponse.data);
      setCheckoutDuplicateReviewed(false);
      setShowCheckout(true);
    } catch {
      setMutationError('טעינת נתוני הסגירה נכשלה. הרשימה נשארה פעילה.');
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleCheckout = async () => {
    if (checkoutPending || (checkoutDuplicates.length && !checkoutDuplicateReviewed)) return;
    setCheckoutPending(true);
    setCheckoutError(false);
    try {
      await checkoutShoppingList(listId, {
        mode: checkoutMode,
        ...(checkoutMode === 'linked' ? { transaction_id: selectedExpense.transaction_id, fingerprint: selectedExpense.fingerprint } : {}),
        ...(checkoutDuplicates.length ? {duplicate_reviewed_ids: checkoutDuplicates.map(c=>c.receipt_id)} : {}),
      }, ...(list._mutation_tokens ? [list] : []));
      const refreshedList = await fetchList({ showLoading: false });
      if (refreshedList?.status !== 'checked_out') {
        setCheckoutError('תוצאת הסגירה לא אומתה. רעננו את הרשימה ובדקו את מצבה.');
        return;
      }
      setShowCheckout(false);
      toast.success({
        title: 'הקנייה נסגרה',
        message: 'הרשימה נסגרה והקנייה נשמרה בהיסטוריה.',
      });
    } catch (error) {
      if (error.response?.data?.error === 'receipt_duplicate_review_required') {
        setCheckoutDuplicateReviewed(false);
        try {setCheckoutDuplicates((await getShoppingReceiptDuplicates(listId)).data);} catch {setShowCheckout(false);setMutationError('בדיקת הכפילויות נכשלה. פתחו שוב את סגירת הקנייה כדי לבדוק.');}
      }
      const code = error.response?.data?.code;
      if (code === 'checkout_transaction_conflict') {
        setSelectedExpense(null);
        setCheckoutMode('');
        setCheckoutError('התנועה השתנתה או כבר קושרה לקנייה. בחרו שוב תנועה זמינה.');
      } else {
        setCheckoutError(workflowErrorMessage(error, 'בדקו את מצב הרשימה, הסריקה ואזהרת הכפילויות לפני ניסיון נוסף.'));
      }
    } finally {
      setCheckoutPending(false);
    }
  };

  if (loading) return <ShoppingDetailSkeleton onBack={onBack} />;

  if (loadError) {
    return (
      <div className="shopping-detail shopping-page" dir="rtl">
        <SecondaryButton type="button" className="shopping-back-button" onClick={onBack}>
          <ChevronRight size={17} aria-hidden="true" />
          חזרה לרשימות
        </SecondaryButton>
        <ErrorState
          level="page"
          title="טעינת פריטי הרשימה נכשלה"
          description="לא ניתן להציג את הרשימה כרגע."
          retryLabel="נסה שוב"
          onRetry={fetchList}
        />
      </div>
    );
  }

  if (!list) {
    return (
      <div className="shopping-detail shopping-page" dir="rtl">
        <ErrorState
          level="page"
          title="הרשימה לא נמצאה"
          description="ייתכן שהיא נמחקה או שאינה זמינה עוד."
          secondaryAction={<SecondaryButton type="button" onClick={onBack}>חזרה לרשימות</SecondaryButton>}
        />
      </div>
    );
  }

  const status = SHOPPING_STATUS[list.status] || SHOPPING_STATUS.draft;
  const readOnly = list.status === 'checked_out' || list.status === 'archived';
  const savedLink = safeShoppingLink(list.link);

  return (
    <div className="shopping-page shopping-detail" dir="rtl">
      <GlassCard className="shopping-detail-header" padding="var(--ft-space-8)">
        <div className="shopping-detail-heading">
          <IconButton type="button" size="touch" aria-label="חזרה לרשימות הקניות" onClick={onBack}>
            <ChevronRight size={18} aria-hidden="true" />
          </IconButton>
          <div className="shopping-detail-heading__copy">
            <h2>{list.title}</h2>
            <div className="shopping-list-card__badges">
              {(list.shopping_list_types?.name || listTypeName) && (
                <span className="shopping-badge shopping-badge--type">{list.shopping_list_types?.name || listTypeName}</span>
              )}
              <span className={`shopping-badge shopping-status ${status.className}`}>{status.label}</span>
            </div>
          </div>
          <ReceiptEntry key={list.id} listId={list.id} />
          {isEditable && (
            <div className="shopping-detail-primary-action">
              <div className="shopping-mobile-action-total">
                <span>{list.status === 'active' ? 'סך שנקנה' : 'עלות משוערת'}</span>
                <MoneyAmount
                  value={confirmedPurchase ? checkoutStats.purchasedCost : list.status === 'active' ? stats.purchasedCost : stats.estimatedCost}
                  minimumFractionDigits={2}
                  maximumFractionDigits={2}
                />
              </div>
              {list.status === 'draft' && (
                <PrimaryButton type="button" loading={activating} onClick={requestActivation}>
                  <ShoppingBag size={16} aria-hidden="true" />
                  הפעלת הרשימה
                </PrimaryButton>
              )}
              {list.status === 'active' && (
                <PrimaryButton type="button" loading={checkoutLoading} loadingText="טוען נתוני סגירה…" onClick={openCheckout}>
                  <Receipt size={16} aria-hidden="true" />
                  סגירת קנייה
                </PrimaryButton>
              )}
            </div>
          )}
        </div>

        {(list.store || savedLink || list.target_date) && (
          <dl className="shopping-list-metadata" aria-label="פרטים נוספים לרשימה">
            {list.store && <div><dt>חנות</dt><dd>{list.store}</dd></div>}
            {savedLink && <div><dt>קישור</dt><dd><a href={savedLink} target="_blank" rel="noopener noreferrer" dir="ltr">{savedLink}</a></dd></div>}
            {list.target_date && <div><dt>תאריך יעד</dt><dd><TechnicalValue><time dateTime={list.target_date}>{formatCalendarDate(list.target_date)}</time></TechnicalValue></dd></div>}
          </dl>
        )}
        {isEditable && <SecondaryButton type="button" ref={editListReturnFocusRef} className="shopping-edit-details" onClick={() => setShowEditList(true)}>
          עריכת פרטי הרשימה
        </SecondaryButton>}

        <details className="shopping-cost-summary"><summary>סיכום הרשימה ועלויות משוערות</summary>
        <div className="shopping-detail-kpis" aria-label="סיכום הרשימה">
          <div className="shopping-detail-kpi"><span>פריטים</span><strong><TechnicalValue>{stats.total}</TechnicalValue></strong></div>
          <div className="shopping-detail-kpi"><span>נקנו</span><strong><TechnicalValue>{stats.purchased}</TechnicalValue></strong></div>
          <div className="shopping-detail-kpi"><span>עלות משוערת</span><MoneyAmount value={stats.estimatedCost} minimumFractionDigits={2} maximumFractionDigits={2} /></div>
          <div className="shopping-detail-kpi is-positive"><span>עלות מה שנקנה</span><MoneyAmount value={stats.purchasedCost} minimumFractionDigits={2} maximumFractionDigits={2} /></div>
        </div>

        </details>
        <div className="shopping-detail-progress">
          <div className="shopping-progress-label">
            <span>התקדמות הקנייה</span>
            <TechnicalValue>{completionPercentage}%</TechnicalValue>
          </div>
          <ProgressBar
            value={completionPercentage}
            tone={completionPercentage === 100 ? 'pos' : 'primary'}
            height={8}
            aria-label="התקדמות הקנייה"
          />
        </div>

        {readOnly && (
          <div className="shopping-readonly-note" role="status">
            <Lock size={16} aria-hidden="true" />
            הרשימה נסגרה בקופה ונשמרת לקריאה בלבד. שינוי פריטים או פתיחה מחדש אינם אפשריים.
          </div>
        )}
      </GlassCard>

      {list.checkout && <p>סגירת הקנייה · {list.checkout.transaction_id ? `תנועה מקושרת ${list.checkout.transaction_id}` : 'ללא קישור לתנועה'}</p>}
      {list.checkout && confirmedPurchase?.basis === 'checkout' &&
        <a href={'/shopping/inventory?purchase=' + list.id}>התאמת קבלה למלאי הקנייה</a>}
      {confirmedPurchase?.basis === 'receipt' && <Alert>הסכום לסגירת הקנייה מבוסס על פריטי הקבלה שאושרו, בנפרד מסימוני הרשימה. לאחר סגירה, אישור קבלה אינו משנה הוצאה קיימת.</Alert>}


      {mutationError && (
        <Alert variant="error" urgent onDismiss={() => setMutationError('')}>
          {mutationError}
        </Alert>
      )}

      {isEditable && <ShoppingQuickEntry key={list.id} list={list} inputRef={itemNameRef} onAdded={() => fetchList({ showLoading: false })} />}

      {items.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="הרשימה עדיין ריקה"
          description={isEditable
            ? 'כתבו מה צריך לקנות — אין צורך במחיר, חנות או קבלה.'
            : 'אין פריטים ברשימה הזו.'}
          primaryAction={isEditable ? (
            <PrimaryButton type="button" onClick={openAddForm}>
              <Plus size={16} aria-hidden="true" />
              הוספת פריט
            </PrimaryButton>
          ) : undefined}
        />
      ) : (
        <div className="shopping-groups" aria-label="פריטי רשימת הקניות">
          {groupedItems.map((group) => (
            <ShoppingItemGroup
              key={group.key}
              group={group}
              editable={isEditable}
              pendingItemId={pendingItemId}
              onToggle={handleToggle}
              onRemove={requestRemoveItem}
              onEdit={async (item,values)=>{await updateShoppingListItem(listId,item.id,values,...(item._mutation_tokens ? [item] : []));await fetchList({showLoading:false});}}
            />
          ))}
        </div>
      )}

      <ShoppingIntelligence key={`habits-${list.id}`} list={list} onChanged={() => fetchList({ showLoading: false })} />

      {showEditList && <ShoppingListDialog open initialList={list} onClose={() => setShowEditList(false)}
        onSave={saveListDetails} returnFocusRef={editListReturnFocusRef} />}

      <ConfirmDialog
        open={Boolean(itemDeleteTarget)}
        title="הסרת פריט מהרשימה"
        message={itemDeleteTarget
          ? `הפריט „${getItemName(itemDeleteTarget)}” יוסר מהרשימה הזו. פריט קטלוג יישאר זמין לרשימות אחרות.`
          : ''}
        confirmLabel="הסרת הפריט"
        cancelLabel="ביטול"
        variant="destructive"
        errorMessage="הסרת הפריט נכשלה. הפריט נשאר ברשימה."
        returnFocusRef={itemDeleteReturnFocusRef}
        onClose={() => setItemDeleteTarget(null)}
        onConfirm={confirmRemoveItem}
      />

      <ConfirmDialog
        open={showActivateConfirm}
        title="הפעלת הרשימה"
        message="אחרי ההפעלה אפשר לסמן פריטים כנקנו ולסגור את הקנייה. הוספת פריטים תישאר זמינה."
        confirmLabel="הפעלת הרשימה"
        cancelLabel="ביטול"
        loading={activating}
        errorMessage="הפעלת הרשימה נכשלה. הרשימה נשארה טיוטה."
        returnFocusRef={activateReturnFocusRef}
        onClose={() => setShowActivateConfirm(false)}
        onConfirm={confirmActivation}
      />

      <CheckoutDialog
        duplicates={checkoutDuplicates}
        duplicateReviewed={checkoutDuplicateReviewed}
        onDuplicateReview={setCheckoutDuplicateReviewed}
        open={showCheckout}
        list={list}
        stats={checkoutStats}
        mode={checkoutMode} onMode={setCheckoutMode}
        selected={selectedExpense} onSelect={setSelectedExpense}
        pending={checkoutPending} error={checkoutError}
        onClose={() => !checkoutPending && setShowCheckout(false)}
        onConfirm={handleCheckout}
        returnFocusRef={checkoutReturnFocusRef}
      />

      <div className="shopping-product-note">
        <Info size={16} aria-hidden="true" />
        פירוט הרשימה נשאר בתוך עמוד הקניות, ללא נתיב נפרד.
      </div>
    </div>
  );
};

export default ShoppingListDetail;
