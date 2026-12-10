import { isBudgetMonth } from '../navigation/budgetOrigin';

import { useRef, useState } from 'react';

import { addManualBudgetFunding, applyBudgetMonthClose, copyBudget, getBudgetMonthAndRecurringDefaultPreview, initializeRecurringBudgets, removeBudgetMonthOverride, removeFundedBudget, setBudgetMonthOverride, setBudgetMonthAndRecurringDefault } from '../services/budgetApi';

const requestKey = () => globalThis.crypto.randomUUID();

const domainMessage = (error, fallback) => {
  const message = error?.response?.data?.error;
  if (!message) return fallback;
  if (/insufficient unallocated/i.test(message)) {
    return 'אין מספיק כסף שטרם הוקצה בחודש היעד. יש להוסיף כסף זמין לפני ההקצאה.';
  }
  if (/already exists/i.test(message)) {
    return 'כבר קיימת היסטוריית תקציב לקטגוריה בחודש זה.';
  }
  if (/inactive/i.test(message)) {
    return 'התקציב אינו פעיל. יש להפעיל אותו מחדש לפני שינוי הסכום.';
  }
  return message;
};
export function useBudgetActions(selectedMonth, setSelectedMonth, month) {
  const {
    commandUncertain, closePreview, setClosePreview, closePreviewLoading, setCloseError,
    refreshBudgets,
  } = month;
  const [editingId, setEditingId] = useState(null);
  const [editAmount, setEditAmount] = useState('');
  const [editScope, setEditScope] = useState('month');
  const [editPending, setEditPending] = useState(false);
  const [editError, setEditError] = useState('');
  const [editPropagationPreview, setEditPropagationPreview] = useState(null);
  const [expandedBudgetId, setExpandedBudgetId] = useState(null);
  const [receiptReview,setReceiptReview]=useState(null);
  const [showCopyDialog, setShowCopyDialog] = useState(false);
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [showFundingPanel, setShowFundingPanel] = useState(false);
  const [newCategoryId, setNewCategoryId] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [addPending, setAddPending] = useState(false);
  const [addError, setAddError] = useState('');
  const [fundingAmount, setFundingAmount] = useState('');
  const [fundingSource, setFundingSource] = useState('');
  const fundingReceipt = useRef(null);
  const [fundingPending, setFundingPending] = useState(false);
  const [fundingError, setFundingError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [recurringPending, setRecurringPending] = useState(false);
  const [recurringError, setRecurringError] = useState('');
  const [closePending, setClosePending] = useState(false);
  const [savingsCloseReview, setSavingsCloseReview] = useState(null);
  const [showReallocation, setShowReallocation] = useState(false);
  const [deficitTarget, setDeficitTarget] = useState(null);
  const [unbudgetedTarget, setUnbudgetedTarget] = useState(null);
  const closeAddPanel = () => {
    if (addPending) return;
    setShowAddPanel(false);
    setNewCategoryId('');
    setNewAmount('');
    setAddError('');
  };
  const closeFundingPanel = () => {
    if (fundingPending) return;
    fundingReceipt.current = null;
    setShowFundingPanel(false);
    setFundingAmount('');
    setFundingSource('');
    setFundingError('');
  };
  const changeMonth = (month) => {
    if (!isBudgetMonth(month) || month === selectedMonth) return;
    closeAddPanel();
    closeFundingPanel();
    setEditingId(null);
    setEditAmount('');
    setEditScope('month');
    setEditError('');
    setEditPropagationPreview(null);
    setExpandedBudgetId(null);
    setRecurringError('');
    setCloseError('');
    setSelectedMonth(month);
  };
  const handleFunding = async () => {
    if (!fundingSource.trim() || !fundingAmount || fundingPending) return;
    setFundingPending(true);
    setFundingError('');
    try {
      const command = { month: selectedMonth, amount: fundingAmount, source_label: fundingSource.trim() };
      const signature = JSON.stringify(command);
      if (fundingReceipt.current?.signature !== signature) {
        fundingReceipt.current = { signature, key: requestKey() };
      }
      await addManualBudgetFunding({ ...command, registration_nonce: fundingReceipt.current.key });
      fundingReceipt.current = null;
      setShowFundingPanel(false);
      setFundingAmount('');
      setFundingSource('');
      refreshBudgets();
    } catch (error) {
      setFundingError(domainMessage(error, 'הוספת הכסף הזמין נכשלה. הפרטים נשמרו ואפשר לנסות שוב.'));
    } finally {
      setFundingPending(false);
    }
  };
  const handleAdd = async () => {
    if (!newCategoryId || newAmount === '' || addPending) return;
    setAddPending(true);
    setAddError('');
    try {
      await setBudgetMonthOverride(selectedMonth, Number(newCategoryId), {
        amount: newAmount,
        registration_nonce: requestKey(),
      });
      setShowAddPanel(false);
      setNewCategoryId('');
      setNewAmount('');
      refreshBudgets();
    } catch (error) {
      setAddError(domainMessage(error, 'הוספת התקציב נכשלה. הבחירה והסכום נשמרו ואפשר לנסות שוב.'));
    } finally {
      setAddPending(false);
    }
  };
  const startEdit = (row) => {
    setExpandedBudgetId(null);
    setEditingId(row.id);
    setEditAmount(row.effectiveBase);
    setEditScope('month');
    setEditError('');
    setEditPropagationPreview(null);
  };
  const cancelEdit = () => {
    if (editPending) return;
    setEditingId(null);
    setEditAmount('');
    setEditScope('month');
    setEditError('');
    setEditPropagationPreview(null);
  };
  const changeEditAmount = (amount) => {
    setEditAmount(amount);
    setEditPropagationPreview(null);
  };
  const changeEditScope = (scope) => {
    setEditScope(scope);
    setEditPropagationPreview(null);
    setEditError('');
  };
  const handleEdit = async (row) => {
    if (editPending || editAmount === '') return;
    setEditPending(true);
    setEditError('');
    try {
      if (editScope === 'month_and_future') {
        if (!editPropagationPreview) {
          const preview = await getBudgetMonthAndRecurringDefaultPreview(
            selectedMonth, row.category_id, { amount: editAmount }
          );
          setEditPropagationPreview(preview.data);
          if (preview.data.can_apply === false) {
            const blocker = preview.data.blocking_months?.[0];
            setEditError(blocker
              ? `לא ניתן להחיל את השינוי על ${blocker.month}: ${blocker.reason}.`
              : 'לא ניתן להחיל את השינוי על כל החודשים.');
          }
          return;
        }
        if (editPropagationPreview.can_apply === false) return;
        await setBudgetMonthAndRecurringDefault(selectedMonth, row.category_id, {
          amount: editAmount,
          registration_nonce: requestKey(),
          preview_fingerprint: editPropagationPreview.fingerprint,
        });
      } else {
        await setBudgetMonthOverride(selectedMonth, row.category_id, {
          amount: editAmount,
          registration_nonce: requestKey(),
        });
      }
      setEditingId(null);
      setEditAmount('');
      setEditScope('month');
      setEditPropagationPreview(null);
      refreshBudgets();
    } catch (error) {
      setEditError(domainMessage(error, 'שמירת התקציב נכשלה. הסכום שהוזן נשמר ואפשר לנסות שוב.'));
      setEditPropagationPreview(null);
    } finally {
      setEditPending(false);
    }
  };
  const handleRemoveOverride = async (row) => {
    if (editPending) return;
    setEditPending(true);
    setEditError('');
    try {
      await removeBudgetMonthOverride(selectedMonth, row.category_id, {
        registration_nonce: requestKey(),
      });
      setEditingId(null);
      setEditAmount('');
      refreshBudgets();
    } catch (error) {
      setEditError(domainMessage(error, 'הסרת השינוי לחודש זה נכשלה. לא בוצע שינוי חלקי.'));
    } finally {
      setEditPending(false);
    }
  };
  const handleDelete = async (row) => {
    await removeFundedBudget(row.id, { registration_nonce: requestKey() });
    refreshBudgets();
  };
  const handleCopy = async (targetMonth) => {
    await copyBudget({ fromMonth: selectedMonth, toMonth: targetMonth, registration_nonce: requestKey() });
    refreshBudgets();
  };
  const handleRecurringInitialization = async () => {
    if (recurringPending) return;
    setRecurringPending(true);
    setRecurringError('');
    try {
      await initializeRecurringBudgets({
        month: selectedMonth,
        registration_nonce: requestKey(),
      });
      refreshBudgets();
    } catch (error) {
      setRecurringError(domainMessage(error, 'החלת התקציבים החוזרים נכשלה. לא בוצעה הקצאה חלקית.'));
    } finally {
      setRecurringPending(false);
    }
  };
  const handleMonthClose = async () => {
    if (closePending || commandUncertain || closePreviewLoading || !closePreview?.can_apply || !closePreview.fingerprint) return;
    if (closePreview.categories?.some(c => c.status === 'ready' && c.policy === 'savings_account')) {
      setSavingsCloseReview(closePreview); return;
    }
    setClosePending(true);
    setCloseError('');
    try {
      await applyBudgetMonthClose({
        source_month: selectedMonth,
        registration_nonce: requestKey(),
        preview_fingerprint: closePreview.fingerprint,
      });
      refreshBudgets();
    } catch (error) {
      const code = error?.response?.data?.code;
      const fallback = code === 'MONTH_DISPOSITION_PREVIEW_STALE' || code === '40001'
        ? 'סקירת סגירת החודש השתנתה. רעננו ובדקו שוב לפני האישור.'
        : 'סגירת החודש נכשלה. לא בוצעה פעולה חלקית.';
      setClosePreview(null);
      setCloseError(code==='40001' || code==='MONTH_DISPOSITION_PREVIEW_STALE' ? fallback : 'תוצאת הסגירה דורשת בדיקה. יש לבדוק את היסטוריית הפעולות ולרענן את הסקירה לפני אישור נוסף.');
    } finally {
      setClosePending(false);
    }
  };
  return {
    editingId, editAmount, editScope, editPending, editError, editPropagationPreview,
    expandedBudgetId, setExpandedBudgetId, receiptReview, setReceiptReview, showCopyDialog,
    setShowCopyDialog, showAddPanel, setShowAddPanel, showFundingPanel,
    setShowFundingPanel, newCategoryId, setNewCategoryId, newAmount, setNewAmount,
    addPending, addError, fundingAmount, setFundingAmount, fundingSource, setFundingSource,
    fundingPending, fundingError, deleteTarget, setDeleteTarget, recurringPending,
    recurringError, closePending, savingsCloseReview, setSavingsCloseReview,
    showReallocation, setShowReallocation, deficitTarget, setDeficitTarget,
    unbudgetedTarget, setUnbudgetedTarget, closeAddPanel, closeFundingPanel, changeMonth,
    handleFunding, handleAdd, startEdit, cancelEdit, changeEditAmount, changeEditScope,
    handleEdit, handleRemoveOverride, handleDelete, handleCopy,
    handleRecurringInitialization, handleMonthClose,
  };
}
