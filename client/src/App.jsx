import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Import from './pages/Import';
import Transactions from './pages/Transactions';
import AddTransaction from './pages/AddTransaction';
import LegoCollection from './pages/LegoCollection';
import Loans from './pages/Loans';
import Budget from './features/budget';
import ShoppingReceiptPage, { ShoppingListRoute } from './pages/Shopping/ShoppingReceiptPage';
import InventoryPage from './features/shopping/inventory/InventoryPage';
import ShoppingLists from './pages/Shopping';
import Tasks from './pages/Tasks';
import Settings from './pages/Settings';
import AnnualSummary from './pages/AnnualSummary';
import Login from './pages/Login';
import ProtectedRoute from './components/ProtectedRoute';
import Savings from './pages/Savings/Savings';
import ShoppingAdministration from './features/shopping/settings/ShoppingAdministration';


function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />

        <Route element={
          <ProtectedRoute>
            <Layout />
          </ProtectedRoute>
        }>
          <Route path="/" element={<Dashboard />} />
          <Route path="/add" element={<AddTransaction />} />
          <Route path="/transactions" element={<Transactions />} />
          <Route path="/lego" element={<LegoCollection />} />
          <Route path="/loans" element={<Loans /> } />
          <Route path="/savings" element={<Savings />} />
          <Route path="/budget" element={<Budget />} />
          <Route path="/import" element={<Import />} />
          <Route path="/shopping/inventory" element={<InventoryPage />} />
          <Route path="/shopping/:listId/receipt" element={<ShoppingReceiptPage />} />
          <Route path="/shopping/:listId" element={<ShoppingListRoute />} />
          <Route path="/shopping" element={<ShoppingLists />} />
          <Route path="/settings/shopping/catalog" element={<ShoppingAdministration />} />
          <Route path="/tasks" element={<Tasks />} />
          <Route path="/edit-transaction/:id" element={<AddTransaction />} />
          <Route path="/annual-summary" element={<AnnualSummary />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
