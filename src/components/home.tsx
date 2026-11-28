import { useState, useRef, useEffect } from 'react';
import {
  LayoutDashboard, Users, ShoppingCart, Settings, Coffee, FileText,
  LogOut, Bell, Search, Menu, Calculator, ChefHat, MonitorCheck,
  Contact, Archive, MapPin, CalendarCheck, History as ClockHistory, Wallet, Award, Target,
  Store, ChevronLeft, ChevronRight, CheckCircle, Package, RefreshCw, ShieldCheck, Clock, Percent, Fingerprint, RotateCcw, X
} from 'lucide-react';
import { useIsMobile } from '../hooks/use-mobile';
import { printerService } from '../lib/PrinterService';
import { WifiVoucherService } from '../lib/WifiVoucherService';
import { Button } from './ui/button';
import { supabase } from '../lib/supabase';
import { PettyCashService } from '../lib/PettyCashService';
import { useAuth } from './auth/AuthProvider';
import { useSessionGuard } from './auth/SessionGuardContext';
import { DashboardView } from './dashboard/DashboardView';
import { UsersView } from './users/UsersView';
import { ContactsView, ContactData } from './contacts/ContactsView';
import { ProductsView } from './products/ProductsView';
import { PurchasesView } from './purchases/PurchasesView';
import { ReportsView } from './reports/ReportsView';
import { AccountingView } from './accounting/AccountingView';
import { SettingsView } from './settings/SettingsView';
import { EmployeesView } from './employees/EmployeesView';
import { AttendanceView } from './attendance/AttendanceView';
import { PayrollView } from './payroll/PayrollView';
import { PerformanceIndicatorMasterView } from './employees/PerformanceIndicatorMasterView';
import { SalesView, SalesOrder, SalesReturn, INITIAL_SALES } from './pos/SalesView';
import { CashierInterface } from './pos/CashierInterface';
import { BranchesView } from './branches/BranchesView';
import { ShiftsView } from './shifts/ShiftsView';
import { InventoryView, Ingredient as InvIngredient, StockMovement } from './inventory/InventoryView';
import { KDSView } from './pos/KDSView';
import { PromosView } from './promos/PromosView';
import { SessionHistoryView } from './pos/SessionHistoryView';
import { DashboardSkeleton } from './skeletons/DashboardSkeleton';
import { PWAInstallButton } from './ui/PWAInstallButton';
import { OrderItem } from '@/types/pos';
import { mockProducts } from '@/data/products';
import { toast } from 'sonner';

type ModuleType = 'dashboard' | 'users' | 'contacts' | 'products' | 'purchases' | 'pos' | 'kds' | 'reports' | 'accounting' | 'settings' | 'employees' | 'attendance' | 'payroll' | 'branches' | 'shifts' | 'performance_indicators' | 'inventory' | 'session_history' | 'promos';

const formatLocalDateForInput = (d: Date) => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};


function Home() {
  const { user, role, permissions, loading, profileEmail, profileName } = useAuth(); // Retrieve actual user data
  const { canLogout, currentSession, requireMandatorySession } = useSessionGuard();

  const [activeModule, setActiveModule] = useState<ModuleType>(
    (localStorage.getItem('winpos_active_module') as ModuleType) || 'dashboard'
  );
  const [salesViewTab, setSalesViewTab] = useState<'history' | 'returns'>('history');
  const [sales, setSales] = useState<SalesOrder[]>([]);

  // Persist active module
  useEffect(() => {
    if (activeModule) {
      localStorage.setItem('winpos_active_module', activeModule);
    }
  }, [activeModule]);

  // Auto-route based on permissions when module mounts or role changes
  useEffect(() => {
    if (!role || loading) return;

    if (!hasPermission(activeModule)) {
      const roleLower = role.toLowerCase();
      let defaultModule: ModuleType = 'dashboard';
      
      if (roleLower === 'cashier' || roleLower === 'kasir' || roleLower === 'waiter' || roleLower === 'pelayan') {
        defaultModule = 'pos';
      } else if (roleLower === 'kitchen' || roleLower === 'dapur') {
        defaultModule = 'kds';
      }
      
      if (hasPermission(defaultModule)) {
        setActiveModule(defaultModule);
      } else {
        // Fallback to first available permitted module
        const allModules: ModuleType[] = ['dashboard', 'users', 'contacts', 'products', 'purchases', 'pos', 'kds', 'reports', 'accounting', 'settings', 'employees', 'attendance', 'payroll', 'branches', 'shifts', 'performance_indicators', 'inventory', 'session_history', 'promos'];
        const firstPermitted = allModules.find(m => hasPermission(m));
        if (firstPermitted) setActiveModule(firstPermitted);
      }
    }
  }, [role, loading, activeModule, permissions]);
  const [returns, setReturns] = useState<SalesReturn[]>([]);
  // const [userRole, setUserRole] = useState<string>('Administrator'); // Replaced by useAuth
  const [isOnline, setIsOnline] = useState(() => {
    return localStorage.getItem('force_offline') === 'true' ? false : navigator.onLine;
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [currentBranchId, setCurrentBranchId] = useState(localStorage.getItem('winpos_current_branch') || '7');
  const [orderItems, setOrderItems] = useState<OrderItem[]>([]);
  const [orderDiscount, setOrderDiscount] = useState(0);
  const [voucherStats, setVoucherStats] = useState({ total: 0, used: 0, available: 0 });
  const [isCashierOpen, setIsCashierOpen] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [autoSelectedTable, setAutoSelectedTable] = useState<string>('');
  const [urlParamProcessed, setUrlParamProcessed] = useState(false); // Track if URL param was processed
  const [autoOpenPayment, setAutoOpenPayment] = useState(false);
  const [autoOpenSaleId, setAutoOpenSaleId] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState(0); // New state for badge
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [contacts, setContacts] = useState<ContactData[]>([]);
  const fetchTransactionsDebounceRef = useRef<any>(null);
  const todayLocal = formatLocalDateForInput(new Date());

  const debouncedFetchTransactions = () => {
    if (fetchTransactionsDebounceRef.current) {
      clearTimeout(fetchTransactionsDebounceRef.current);
    }
    fetchTransactionsDebounceRef.current = setTimeout(() => {
      fetchTransactions();
    }, 1000); // 1s debounce
  };

  // Persist Branch Selection
  useEffect(() => {
    if (currentBranchId) {
      localStorage.setItem('winpos_current_branch', currentBranchId);
    }
  }, [currentBranchId]);

  const [employees, setEmployees] = useState<any[]>([]);

  // POS State
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [pendingOrders, setPendingOrders] = useState<SalesOrder[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [topSellingProducts, setTopSellingProducts] = useState<string[]>([]);

  // Restored Missing States
  const [units, setUnits] = useState<any[]>([]);
  const [brands, setBrands] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [purchaseReturns, setPurchaseReturns] = useState<any[]>([]);

  // Centralized State for Integration
  const [attendanceLogs, setAttendanceLogs] = useState<any[]>([]);
  const [performanceIndicators, setPerformanceIndicators] = useState<any[]>([]);
  const [performanceEvaluations, setPerformanceEvaluations] = useState<any[]>([]);
  const fetchBranchDataDebounceRef = useRef<any>(null);
  const fetchGlobalDataDebounceRef = useRef<any>(null);

  // --- Handlers ---
  const handleTableCRUD = async (action: 'create' | 'update' | 'delete', data: any) => {
    try {
      if (action === 'create') {
        const { id, ...rest } = data;
        const payload = { ...rest, branch_id: currentBranchId };
        const { error } = await supabase.from('tables').insert([payload]);
        if (error) throw error;
        toast.success('Meja berhasil ditambahkan');
      } else if (action === 'update') {
        const { id, ...rest } = data;
        const { error } = await supabase.from('tables').update(rest).eq('id', id);
        if (error) throw error;
        toast.success('Meja berhasil diupdate');
      } else if (action === 'delete') {
        const { error } = await supabase.from('tables').delete().eq('id', data.id);
        if (error) throw error;
        toast.success('Meja berhasil dihapus');
      }
      if (currentBranchId) fetchBranchData(currentBranchId);
    } catch (err: any) {
      toast.error('Error Table: ' + err.message);
    }
  };

  const handlePaymentMethodCRUD = async (action: 'create' | 'update' | 'delete', data: any) => {
    try {
      if (action === 'create') {
        const { error } = await supabase.from('payment_methods').insert([data]);
        if (error) throw error;
        toast.success('Metode pembayaran ditambahkan');
      } else if (action === 'update') {
        const { id, ...rest } = data;
        const { error } = await supabase.from('payment_methods').update(rest).eq('id', id);
        if (error) throw error;
        toast.success('Metode pembayaran diperbarui');
      } else if (action === 'delete') {
        const { error } = await supabase.from('payment_methods').delete().eq('id', data.id);
        if (error) throw error;
        toast.success('Metode pembayaran dihapus');
      }
    } catch (err: any) {
      toast.error('Gagal memproses metode pembayaran: ' + err.message);
    }
  };

  const handleModuleClick = (moduleId: string) => {
    if (moduleId === 'kasir') {
      setIsCashierOpen(true);
    } else {
      setActiveModule(moduleId as ModuleType);
    }
  };



  const handleClearTableStatus = async (tableNo: string) => {
    try {
      const { error } = await supabase
        .from('tables')
        .update({ status: 'Available' })
        .eq('number', tableNo)
        .eq('branch_id', Number(currentBranchId));

      if (error) throw error;
      toast.success(`Meja ${tableNo} sekarang tersedia`);
      if (currentBranchId) fetchBranchData(currentBranchId);
    } catch (err: any) {
      toast.error('Gagal update status meja: ' + err.message);
    }
  };

  const formatPeriod = (dateString: string) => {
    try {
      const date = new Date(dateString);
      const months = [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
      ];
      return `${months[date.getMonth()]} ${date.getFullYear()}`;
    } catch (e) {
      return '';
    }
  };

  const syncPerformanceToPayroll = async (data: any, employeeId: number) => {
    try {
      const allowanceAmount = Math.round(data.base_salary * (data.total_score / 100));
      const period = formatPeriod(data.evaluation_date);
      const emp = employees.find(e => e.id === Number(employeeId));
      
      if (emp && period) {
        const { data: existingPayroll } = await supabase
          .from('payrolls')
          .select('id, status')
          .eq('employee_name', emp.name)
          .eq('period', period)
          .maybeSingle();

        if (existingPayroll) {
          if (existingPayroll.status === 'Pending') {
            await supabase.from('payrolls').update({ allowance: allowanceAmount }).eq('id', existingPayroll.id);
            toast.info(`Payroll ${emp.name} (${period}) diperbarui otomatis`);
          } else {
            toast.warning(`Payroll ${emp.name} (${period}) sudah berstatus PAID. Tunjangan kinerja tidak diubah.`);
          }
        } else {
          await supabase.from('payrolls').insert([{
            employee_name: emp.name,
            employee_id: emp.id,
            position: emp.position || '-',
            basic_salary: data.base_salary,
            allowance: allowanceAmount,
            deduction: 0,
            status: 'Pending',
            period: period,
            branch_id: currentBranchId ? Number(currentBranchId) : null
          }]);
          toast.success(`Draft Payroll ${emp.name} (${period}) dibuat otomatis`);
        }
      }
    } catch (syncErr: any) {
      console.error('Payroll sync error:', syncErr);
    }
  };

  // --- END HANDLERS ---

  // Inventory Handlers
  const buildIngredientPayload = (rawData: any) => {
    const payload: Record<string, any> = {
      last_updated: formatLocalDateForInput(new Date())
    };

    if (rawData.name !== undefined) payload.name = String(rawData.name || '').trim();
    if (rawData.unit !== undefined) payload.unit = String(rawData.unit || '').trim();
    if (rawData.category !== undefined) payload.category = String(rawData.category || '').trim();
    if (rawData.current_stock !== undefined) payload.current_stock = Number(rawData.current_stock || 0);
    if (rawData.min_stock !== undefined) payload.min_stock = Number(rawData.min_stock || 0);
    if (rawData.cost_per_unit !== undefined) payload.cost_per_unit = Number(rawData.cost_per_unit || 0);
    if (rawData.branch_id !== undefined) payload.branch_id = rawData.branch_id;

    return payload;
  };

  const syncProductsByIngredient = async (ingredientId: number | string) => {
    try {
      const numIngId = Number(ingredientId);
      if (!numIngId) return [];

      // 1. Find all products that have recipes using this ingredient
      const { data: links } = await supabase
        .from('product_recipes')
        .select('product_id')
        .eq('ingredient_id', numIngId);

      const syncedProductNames: string[] = [];

      if (links && links.length > 0) {
        const uniqueProdIds = Array.from(new Set(links.map(l => l.product_id)));
        
        for (const prodId of uniqueProdIds) {
          // Fetch ALL recipe ingredients for this product
          const { data: pRecipes } = await supabase
            .from('product_recipes')
            .select('ingredient_id, amount')
            .eq('product_id', prodId);

          if (!pRecipes || pRecipes.length === 0) continue;

          // Fetch stock of all ingredients in this recipe
          const reqIngIds = pRecipes.map(r => r.ingredient_id);
          const { data: ings } = await supabase
            .from('ingredients')
            .select('id, current_stock')
            .in('id', reqIngIds);

          const stockMap = new Map((ings || []).map(i => [i.id, Number(i.current_stock) || 0]));

          let minPortions = Infinity;
          for (const r of pRecipes) {
            const reqAmount = Number(r.amount) || 0;
            if (reqAmount > 0) {
              const ingStock = stockMap.get(r.ingredient_id) ?? 0;
              const portions = Math.floor(Math.max(0, ingStock) / reqAmount);
              if (portions < minPortions) {
                minPortions = portions;
              }
            }
          }

          const finalStock = minPortions === Infinity ? 0 : minPortions;
          await supabase.from('products').update({ stock: finalStock }).eq('id', prodId);

          const { data: p } = await supabase.from('products').select('name').eq('id', prodId).single();
          if (p) syncedProductNames.push(`${p.name} (${finalStock} porsi)`);
        }
      }

      // 2. Direct match fallback (products WITHOUT any recipe that match ingredient name/code 1:1)
      const { data: ing } = await supabase.from('ingredients').select('name, code, current_stock').eq('id', numIngId).single();
      if (ing) {
        const { data: matchProds } = await supabase
          .from('products')
          .select('id, name')
          .or(`name.ilike.${ing.name}${ing.code ? `,code.ilike.${ing.code}` : ''}`);

        if (matchProds) {
          for (const mp of matchProds) {
            const { count } = await supabase
              .from('product_recipes')
              .select('*', { count: 'exact', head: true })
              .eq('product_id', mp.id);

            if (!count || count === 0) {
              const directStock = Math.max(0, Number(ing.current_stock) || 0);
              await supabase.from('products').update({ stock: directStock }).eq('id', mp.id);
              syncedProductNames.push(`${mp.name} (${directStock})`);
            }
          }
        }
      }

      return syncedProductNames;
    } catch (err) {
      console.error('Error in syncProductsByIngredient:', err);
      return [];
    }
  };

  const handleIngredientCRUD = async (action: 'create' | 'update' | 'delete' | 'delete_movement' | 'update_movement', data: any) => {
    try {
      if (action === 'create') {
        const payload = buildIngredientPayload(data);
        const { data: insertedIngredient, error } = await supabase
          .from('ingredients')
          .insert([payload])
          .select()
          .single();
        if (error) throw error;

        if (insertedIngredient) {
          setInventoryIngredients(prev =>
            [...prev, insertedIngredient].sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
          );
        }
        toast.success('Bahan baku berhasil ditambahkan');
      } else if (action === 'update') {
        const { id } = data;
        const payload = buildIngredientPayload(data);
        const { data: updatedIngredient, error } = await supabase
          .from('ingredients')
          .update(payload)
          .eq('id', id)
          .select()
          .single();
        if (error) throw error;

        // [NEW] Record stock movement for manual overwrites with delta calculation
        if (payload.current_stock !== undefined) {
          const { data: ing } = await supabase.from('ingredients').select('name, unit, current_stock').eq('id', id).single();
          if (ing) {
            const oldStock = Number(ing.current_stock || 0);
            const newStock = Number(payload.current_stock);
            const delta = newStock - oldStock;
            
            if (delta !== 0) {
              await supabase.from('stock_movements').insert([{
                ingredient_id: id,
                ingredient_name: ing.name,
                branch_id: currentBranchId,
                type: delta > 0 ? 'IN' : 'OUT',
                quantity: Math.abs(delta),
                unit: ing.unit,
                reason: 'Update Manual (Edit Data)',
                user: user?.user_metadata?.name || 'Admin'
              }]);
            }
          }
          await syncProductsByIngredient(id);
        }

        setInventoryIngredients(prev =>
          prev.map(item => item.id === id ? { ...item, ...(updatedIngredient || payload) } : item)
        );
        toast.success('Bahan baku berhasil diupdate');
      } else if (action === 'delete') {
        const { error } = await supabase.from('ingredients').delete().eq('id', data.id);
        
        if (error) {
          if (error.code === '23503') {
            toast.error('Gagal menghapus: Bahan baku ini sudah memiliki riwayat stok atau resep. Gunakan fitur "Hapus Mutasi" jika ingin membersihkan riwayat.');
            return;
          }
          throw error;
        }
        
        setInventoryIngredients(prev => prev.filter(item => item.id !== data.id));
        toast.success('Bahan baku berhasil dihapus');
      } else if (action === 'delete_movement') {
        // 1. Get movement details to know how much to revert
        const { data: movement } = await supabase.from('stock_movements').select('*').eq('id', data.id).single();
        
        if (movement) {
          const { error: delError } = await supabase.from('stock_movements').delete().eq('id', data.id);
          if (delError) throw delError;

          // 2. Revert the stock (Inverse of the original movement)
          const qtyToRevert = Number(movement.quantity);
          const { data: ing } = await supabase.from('ingredients').select('current_stock').eq('id', movement.ingredient_id).single();
          
          if (ing) {
            let newStock = Number(ing.current_stock);
            if (movement.type === 'IN') newStock -= qtyToRevert;
            else if (movement.type === 'OUT') newStock += qtyToRevert;
            
            await supabase.from('ingredients').update({ current_stock: newStock }).eq('id', movement.ingredient_id);
            
            // 3. Smart Sync to Products (Bottleneck for recipes, or direct 1:1 match)
            await syncProductsByIngredient(movement.ingredient_id);
          }
          
          setInventoryHistory(prev => prev.filter(m => m.id !== data.id));
          toast.success('Catatan mutasi dihapus & stok berhasil dikembalikan');
        }
      } else if (action === 'update_movement') {
        const { id, reason, type: newType, quantity: newQty, user: movUser } = data;
        
        // 1. Get old movement to calculate reversal
        const { data: oldMov, error: fetchOldError } = await supabase.from('stock_movements').select('*').eq('id', id).single();
        if (fetchOldError) throw fetchOldError;

        const { error: updateMovError } = await supabase
          .from('stock_movements')
          .update({ 
            reason, 
            type: newType || oldMov.type, 
            quantity: newQty !== undefined ? Number(newQty) : oldMov.quantity,
            user: movUser || oldMov.user 
          })
          .eq('id', id);
        
        if (updateMovError) throw updateMovError;
        
        // 2. Revert old stock and apply new stock
        const { data: ing, error: fetchIngError } = await supabase.from('ingredients').select('current_stock').eq('id', oldMov.ingredient_id).single();
        if (fetchIngError) throw fetchIngError;

        let currentStock = Number(ing.current_stock);
        
        // Revert old
        if (oldMov.type === 'IN') currentStock -= Number(oldMov.quantity);
        else if (oldMov.type === 'OUT') currentStock += Number(oldMov.quantity);

        // Apply new
        const finalType = newType || oldMov.type;
        const finalQty = newQty !== undefined ? Number(newQty) : Number(oldMov.quantity);

        if (finalType === 'IN') currentStock += finalQty;
        else if (finalType === 'OUT') currentStock -= finalQty;

        const { error: updateIngError } = await supabase.from('ingredients').update({ current_stock: currentStock }).eq('id', oldMov.ingredient_id);
        if (updateIngError) throw updateIngError;

        // 3. Smart Sync to Products (Bottleneck for recipes, or direct 1:1 match)
        await syncProductsByIngredient(oldMov.ingredient_id);

        toast.success('Mutasi berhasil diperbarui & stok disesuaikan');
      }
      
      if (currentBranchId) fetchBranchData(currentBranchId);
    } catch (err: any) {
      console.error('Error Ingredient:', err);
      toast.error('Gagal memproses bahan baku: ' + (err.message || 'Error tidak dikenal'));
    }
  };

  const handleStockAdjustment = async (adjustment: any) => {
    try {
      const { ingredientId, ingredientName, type, quantity, unit, reason, user } = adjustment;
      const qty = Number(quantity);

      // 1. Insert Movement
      const { error: moveError } = await supabase.from('stock_movements').insert([{
        ingredient_id: ingredientId,
        ingredient_name: ingredientName,
        branch_id: currentBranchId,
        type,
        quantity: qty,
        unit,
        reason,
        user: user || 'System'
      }]);
      if (moveError) throw moveError;

      // 2. Update Ingredient Stock
      const { data: ing } = await supabase.from('ingredients').select('current_stock, name, unit, cost_per_unit').eq('id', ingredientId).single();
      if (ing) {
        let newStock = Number(ing.current_stock);
        let finalType = type;
        let finalQty = qty;
        const costPerUnit = Number(ing.cost_per_unit || 0);

        if (type === 'IN') {
          newStock += qty;
        } else if (type === 'OUT') {
          newStock -= qty;
        } else if (type === 'ADJUSTMENT' || type === 'VERIFICATION') {
          const delta = qty - newStock;
          newStock = qty;
          finalQty = Math.abs(delta);
          finalType = delta >= 0 ? 'IN' : 'OUT';
          
          // Re-insert with calculated delta for better reporting if it was an adjustment
          // Delete the absolute record first
          await supabase.from('stock_movements').delete().match({ 
            ingredient_id: ingredientId, 
            type: type, 
            quantity: qty, 
            reason: reason 
          }).limit(1);

          const { data: movementData } = await supabase.from('stock_movements').insert([{
            ingredient_id: ingredientId,
            ingredient_name: ing.name,
            branch_id: currentBranchId,
            type: finalType,
            quantity: finalQty,
            unit: ing.unit,
            reason: reason || 'Penyesuaian Stok',
            user: user || 'System'
          }]).select().single();

          // [NEW] Accounting Integration for Stock Opname
          if (reason && reason.toLowerCase().includes('stock opname') && costPerUnit > 0) {
            const amount = finalQty * costPerUnit;
            const isGain = finalType === 'IN';
            
            await supabase.from('journal_entries').insert([{
              date: formatLocalDateForInput(new Date()),
              description: `Stock Opname: ${ing.name} (${isGain ? 'Kelebihan' : 'Kekurangan'} ${finalQty} ${ing.unit})`,
              debit_account: isGain ? '106' : '505', // 106: Inventory Asset, 505: Inventory Loss
              credit_account: isGain ? '402' : '106', // 402: Other Income, 106: Inventory Asset
              amount: amount,
              reference_id: String(movementData?.id || ingredientId),
              source_type: 'stock_adjustment'
            }]);
            console.log(`[Accounting] Stock Opname journalized: ${amount}`);
          }
        }

        const { error: updateError } = await supabase.from('ingredients')
          .update({ current_stock: newStock, last_updated: new Date() })
          .eq('id', ingredientId);

        if (updateError) throw updateError;

        // Smart Sync: Link by Recipe (Bottleneck) OR Name Match
        try {
          const syncedNames = await syncProductsByIngredient(ingredientId);

          if (syncedNames.length > 0) {
            toast.success('Stok & Porsi Diperbarui', {
              description: `Berhasil update porsi riil: ${Array.from(new Set(syncedNames)).slice(0, 3).join(', ')}${syncedNames.length > 3 ? '...' : ''}`,
              duration: 5000
            });
          } else {
            toast.success('Stok bahan baku diperbarui');
          }
        } catch (e) { console.error('Smart sync error:', e); }
      }
    } catch (err: any) {
      console.error('Error Stock Adjustment:', err);
      toast.error('Gagal update stok: ' + (err.message || 'Error tidak dikenal'));
    }
  };

  // --- State ---
  const [paymentMethods, setPaymentMethods] = useState<any[]>([]);
  const [payrollData, setPayrollData] = useState<any[]>([]);
  const [branches, setBranches] = useState<any[]>([]);
  const [shifts, setShifts] = useState<any[]>([]);
  const [shiftSchedules, setShiftSchedules] = useState<any[]>([]);



  // Inventory & HPP State

  const [inventoryIngredients, setInventoryIngredients] = useState<any[]>([]);
  const [inventoryHistory, setInventoryHistory] = useState<any[]>([]);


  // --- Master Data State ---






  // --- Accounting State ---
  const [accounts, setAccounts] = useState<any[]>([]);
  const [journalEntries, setJournalEntries] = useState<any[]>([]);
  const [activeCashierNames, setActiveCashierNames] = useState<string[]>([]);

  const [storeSettings, setStoreSettings] = useState<any>({
    store_name: 'Winny Pangeran Natakusuma',
    receipt_header: 'Winny Pangeran Natakusuma',
    receipt_footer: 'Thank You',
    receipt_paper_width: '58mm',
    show_date: true,
    show_waiter: true,
    show_table: true,
    show_customer_name: true,
    show_customer_status: true,
    show_logo: true,
    receipt_logo_url: '',
    address: '',
    enable_table_management: true,
    sales_view_percentage: 70
  });

  // --- WiFi Voucher State ---
  const fetchVoucherStats = async () => {
    if (!currentBranchId) return;
    const stats = await WifiVoucherService.getCounts(currentBranchId);
    setVoucherStats(stats);
  };

  useEffect(() => {
    fetchVoucherStats();
    const interval = setInterval(fetchVoucherStats, 30000);
    return () => clearInterval(interval);
  }, [currentBranchId]);

  // --- Active Cashiers Logic ---
  const fetchActiveCashiers = async () => {
    if (!currentBranchId) return;
    try {
      const { data, error } = await supabase
        .from('cashier_sessions')
        .select('employee_name')
        .eq('branch_id', currentBranchId)
        .eq('status', 'open');
      
      if (error) throw error;
      const names = Array.from(new Set((data || []).map(s => s.employee_name).filter(Boolean)));
      setActiveCashierNames(names as string[]);
    } catch (err) {
      console.error('Failed to fetch active cashiers:', err);
    }
  };

  useEffect(() => {
    fetchActiveCashiers();
    const interval = setInterval(fetchActiveCashiers, 5 * 60 * 1000);
    return () => clearInterval(interval);
  }, [currentBranchId]);

  // --- Master Data Integration ---
  const fetchGlobalData = async () => {
    const safeFetch = async (promise: any, name: string) => {
      try {
        const res = await promise;
        if (res.error) console.warn(`Error fetching ${name}:`, res.error.message);
        return res;
      } catch (err) {
        console.error(`Crash fetching ${name}:`, err);
        return { data: null, error: err };
      }
    };

    const results = await Promise.all([
      safeFetch(supabase.from('categories').select('*').order('sort_order'), 'categories'),
      safeFetch(supabase.from('units').select('*').order('name'), 'units'),
      safeFetch(supabase.from('brands').select('*').order('name'), 'brands'),
      safeFetch(supabase.from('contacts').select('*').order('name'), 'contacts'),
      safeFetch(supabase.from('branches').select('*').order('id'), 'branches'),
      safeFetch(supabase.from('shifts').select('*').order('id'), 'shifts'),
      safeFetch(supabase.from('store_settings').select('*').eq('id', 1).maybeSingle(), 'settings'),
      safeFetch(supabase.from('payment_methods').select('*').order('name'), 'payment_methods')
    ]);

    const [categoriesRes, unitsRes, brandsRes, contactsRes, branchesRes, shiftsRes, settingsRes, paymentsRes] = results;

    if (categoriesRes.data) setCategories(categoriesRes.data);
    if (unitsRes.data) setUnits(unitsRes.data);
    if (brandsRes.data) setBrands(brandsRes.data);
    if (contactsRes.data) setContacts(contactsRes.data);
    if (branchesRes.data) {
      setBranches(branchesRes.data);
      if (branchesRes.data.length > 0) {
        const isValid = branchesRes.data.find(b => String(b.id) === currentBranchId);
        if (!currentBranchId || !isValid) {
          const defaultBranchId = String(branchesRes.data[0].id);
          setCurrentBranchId(defaultBranchId);
        }
      }
    }
    if (shiftsRes.data) setShifts(shiftsRes.data);
    if (settingsRes.data) setStoreSettings(settingsRes.data);
    if (paymentsRes.data) setPaymentMethods(paymentsRes.data);
  };

  const fetchTopSellingProducts = async (branchId: string) => {
    try {
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const { data, error } = await supabase
        .from('sale_items')
        .select('product_name, quantity, sales!inner(date, branch_id)')
        .eq('sales.branch_id', Number(branchId))
        .gte('sales.date', thirtyDaysAgo.toISOString());
      if (error) throw error;
      const counts: Record<string, number> = {};
      (data || []).forEach(item => {
        const name = item.product_name;
        if (name) counts[name] = (counts[name] || 0) + (Number(item.quantity) || 1);
      });
      const sorted = Object.entries(counts)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 50)
        .map(([name]) => name);
      setTopSellingProducts(sorted);
    } catch (err) {
      console.error('Error fetching top products:', err);
    }
  };

  const fetchBranchData = async (branchId: string) => {
    if (!branchId) return;
    const safeFetch = async (promise: any, name: string) => {
      try {
        const res = await promise;
        if (res.error) console.warn(`Error fetching ${name}:`, res.error.message);
        return res;
      } catch (err) {
        console.error(`Crash fetching ${name}:`, err);
        return { data: null, error: err };
      }
    };
    const minDate = new Date();
    minDate.setDate(minDate.getDate() - 45);
    minDate.setHours(0, 0, 0, 0);

    const results = await Promise.all([
      safeFetch(supabase.from('products').select('*, recipe:product_recipes(ingredientId:ingredient_id, amount), addons:product_addons(*)').eq('branch_id', Number(branchId)).order('sort_order', { ascending: true }), 'products'),
      safeFetch(supabase.from('shift_schedules').select('*').order('date'), 'schedules'), 
      safeFetch(supabase.from('tables').select('*').eq('branch_id', Number(branchId)).order('number'), 'tables'),
      safeFetch(supabase.from('ingredients').select('*').eq('branch_id', Number(branchId)).order('name'), 'ingredients'),
      safeFetch(supabase.from('stock_movements').select('*').or(`branch_id.eq.${branchId},branch_id.is.null`).order('created_at', { ascending: false }).limit(200), 'movements'),
    ]);
    const [productsRes, schedulesRes, tablesRes, ingredientsRes, movementsRes] = results;
    if (productsRes.data) setProducts(productsRes.data);
    if (schedulesRes.data) setShiftSchedules(schedulesRes.data);
    if (tablesRes.data) setTables(tablesRes.data);
    if (ingredientsRes.data) setInventoryIngredients(ingredientsRes.data);
    if (movementsRes.data) setInventoryHistory(movementsRes.data);

    const { data: indicatorsData } = await supabase.from('performance_indicators').select('*').or(`branch_id.eq.${branchId},branch_id.is.null`).order('created_at', { ascending: true });
    if (indicatorsData) setPerformanceIndicators(indicatorsData);
    const { data: evaluationsData } = await supabase.from('performance_evaluations').select('*').eq('branch_id', branchId).order('evaluation_date', { ascending: false });
    if (evaluationsData) setPerformanceEvaluations(evaluationsData);
  };

  const debouncedFetchBranchData = (branchId: string) => {
    if (fetchBranchDataDebounceRef.current) clearTimeout(fetchBranchDataDebounceRef.current);
    fetchBranchDataDebounceRef.current = setTimeout(() => {
      fetchBranchData(branchId);
    }, 1500); // 1.5s debounce for heavy branch data
  };

  const debouncedFetchGlobalData = () => {
    if (fetchGlobalDataDebounceRef.current) clearTimeout(fetchGlobalDataDebounceRef.current);
    fetchGlobalDataDebounceRef.current = setTimeout(() => {
      fetchGlobalData();
    }, 1000);
  };





  const syncData = async () => {
    if (isSyncing) return;
    setIsSyncing(true);
    const toastId = toast.loading('Mensinkronisasi data...');
    try {
      await Promise.all([
        fetchGlobalData(),
        fetchBranchData(currentBranchId),
        fetchActiveCashiers(),
        fetchTopSellingProducts(currentBranchId)
      ]);
      toast.success('Data berhasil disinkronkan', { id: toastId });
    } catch (err) {
      console.error('Sync failed:', err);
      toast.error('Gagal sinkronisasi data', { id: toastId });
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    fetchGlobalData();

    // Subscribe to global changes
    const globalChannels = [
      supabase.channel('categories_all').on('postgres_changes', { event: '*', schema: 'public', table: 'categories' }, debouncedFetchGlobalData).subscribe(),
      supabase.channel('units_all').on('postgres_changes', { event: '*', schema: 'public', table: 'units' }, debouncedFetchGlobalData).subscribe(),
      supabase.channel('brands_all').on('postgres_changes', { event: '*', schema: 'public', table: 'brands' }, debouncedFetchGlobalData).subscribe(),
      supabase.channel('contacts_all').on('postgres_changes', { event: '*', schema: 'public', table: 'contacts' }, debouncedFetchGlobalData).subscribe(),
      supabase.channel('branches_all').on('postgres_changes', { event: '*', schema: 'public', table: 'branches' }, debouncedFetchGlobalData).subscribe(),
      supabase.channel('shifts_all').on('postgres_changes', { event: '*', schema: 'public', table: 'shifts' }, debouncedFetchGlobalData).subscribe(),
      supabase.channel('settings_all').on('postgres_changes', { event: '*', schema: 'public', table: 'store_settings' }, debouncedFetchGlobalData).subscribe(),
      supabase.channel('payments_all').on('postgres_changes', { event: '*', schema: 'public', table: 'payment_methods' }, debouncedFetchGlobalData).subscribe(),
    ];

    return () => {
      globalChannels.forEach(ch => ch.unsubscribe());
    };
  }, []);

  useEffect(() => {
    if (currentBranchId) {
      fetchBranchData(currentBranchId);
      fetchTopSellingProducts(currentBranchId);
    }

    // Subscribe to branch-specific changes
    const branchChannels = [
      supabase.channel('products_branch').on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('schedules_branch').on('postgres_changes', { event: '*', schema: 'public', table: 'shift_schedules' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('ingredients_branch').on('postgres_changes', { event: '*', schema: 'public', table: 'ingredients' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('movements_branch').on('postgres_changes', { event: '*', schema: 'public', table: 'stock_movements' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('tables_branch').on('postgres_changes', { event: '*', schema: 'public', table: 'tables' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('employee_assessments').on('postgres_changes', { event: '*', schema: 'public', table: 'employee_assessments' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('assessment_criteria').on('postgres_changes', { event: '*', schema: 'public', table: 'assessment_criteria' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('product_recipes_branch').on('postgres_changes', { event: '*', schema: 'public', table: 'product_recipes' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('product_addons_branch').on('postgres_changes', { event: '*', schema: 'public', table: 'product_addons' }, () => currentBranchId && debouncedFetchBranchData(currentBranchId)).subscribe(),
      supabase.channel('wifi_vouchers_branch').on('postgres_changes', { event: '*', schema: 'public', table: 'wifi_vouchers' }, () => fetchVoucherStats()).subscribe(),
    ];

    return () => {
      branchChannels.forEach(ch => ch.unsubscribe());
    };
  }, [currentBranchId]);

  // --- Purchases Integration ---
  const fetchPurchases = async () => {
    if (!currentBranchId) return;
    
    const minDate = new Date();
    minDate.setDate(minDate.getDate() - 45);
    minDate.setHours(0, 0, 0, 0);

    const { data: pData } = await supabase.from('purchases').select('*').eq('branch_id', Number(currentBranchId)).gte('date', minDate.toISOString()).order('created_at', { ascending: false });
    const { data: rData } = await supabase.from('purchase_returns').select('*').order('created_at', { ascending: false });

    if (pData) setPurchases(pData);
    if (rData) setPurchaseReturns(rData);
  };

  useEffect(() => {
    fetchPurchases();
    const purchaseChannels = [
      supabase.channel('purchases_all').on('postgres_changes', { event: '*', schema: 'public', table: 'purchases' }, () => fetchPurchases()).subscribe(),
      supabase.channel('returns_all').on('postgres_changes', { event: '*', schema: 'public', table: 'purchase_returns' }, () => fetchPurchases()).subscribe(),
    ];
    return () => {
      purchaseChannels.forEach(ch => ch.unsubscribe());
    };
  }, [currentBranchId]);

  // --- Sales & POS Integration ---

  // Polling for Kiosk Orders and Badge Count
  // Ref to track last processed order ID for immediate access in listeners
  const lastProcessedOrderIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (!currentBranchId || loading) return;

    let isMounted = true;
    let timeoutId: any;

    const checkNewOrders = async () => {
      try {
        // 1. Get Count of Pending Orders for Badge
        const { count, error: countError } = await supabase
          .from('sales')
          .select('*', { count: 'exact', head: true })
          .eq('branch_id', Number(currentBranchId))
          .in('status', ['Pending', 'Unpaid']);

        if (isMounted && !countError) setPendingCount(count || 0);

        // 2. Check for NEW order to notify
        const { data } = await supabase
          .from('sales')
          .select('*, items:sale_items(id)')
          .eq('branch_id', Number(currentBranchId))
          .in('status', ['Pending', 'Unpaid'])
          .gt('id', lastProcessedOrderIdRef.current || 0)
          .order('id', { ascending: false })
          .limit(1);

        if (isMounted && data && data.length > 0) {
          const latestOrder = data[0];
          const itemCount = (latestOrder.items || []).length;
          
          if (latestOrder.id > (lastProcessedOrderIdRef.current || 0) && itemCount > 0) {
            lastProcessedOrderIdRef.current = latestOrder.id;
            
            // [REFINED] Robust Kiosk Detection
            const isDisplayOrder = !latestOrder.waiter_name || 
                                  latestOrder.waiter_name === 'Kiosk' || 
                                  latestOrder.waiter_name === 'User Display' ||
                                  latestOrder.waiter_name === 'Self-Service Kiosk';
            const targetTable = latestOrder.table_no || latestOrder.tableNo || latestOrder.table_number;

            // [NEW] Respect disable_web_kiosk_notifications for Web App
            // Suppress auto-open and popups for Display/Kiosk orders
            const shouldSuppress = true;


            if (shouldSuppress) {
              console.log('[Polling] Suppression active for display/settings. Skipping UI alerts.');
              // We still want to fetch transactions so the list is updated quietly
              await fetchTransactions();
              return;
            }

            console.log('[Polling] Auto-opening order:', latestOrder.id);
            
            const prepareAndOpen = async () => {
              await fetchTransactions();
              setTimeout(() => {
                if (targetTable) setAutoSelectedTable(String(targetTable));
                else setAutoSelectedTable('');
                
                setAutoOpenSaleId(latestOrder.id);
                setAutoOpenPayment(false); 
                setIsCashierOpen(true);
              }, 100);
            };

            prepareAndOpen();

            toast.success(`Order Baru Masuk #${latestOrder.order_no}`, {
              action: {
                label: 'Buka',
                onClick: () => {
                  setIsCashierOpen(true);
                  setAutoOpenSaleId(latestOrder.id);
                  if (targetTable) setAutoSelectedTable(String(targetTable));
                  setAutoOpenPayment(false);
                }
              }
            });
          }
        }
      } catch (err) {
        if (isMounted) console.error('Polling Error:', err);
      } finally {
        if (isMounted) {
          timeoutId = setTimeout(checkNewOrders, 3000);
        }
      }
    };

    checkNewOrders(); // Run immediately once
    return () => {
      isMounted = false;
      clearTimeout(timeoutId);
    };
  }, [currentBranchId, role, loading, storeSettings]);


  const fetchTransactions = async () => {
    if (loading) return;
    if (!currentBranchId) return;

    // [OPTIMIZED] Fetch only the most recent 500 sales to prevent lag during high traffic.
    const { data: salesData, error: salesError } = await supabase
      .from('sales')
      .select(`
        *,
        items:sale_items(
          id, 
          product_id,
          product_name, 
          quantity, 
          price, 
          target, 
          status,
          notes,
          cost,
          product:product_id(category)
        )
      `)
      .eq('branch_id', Number(currentBranchId))
      .order('date', { ascending: false })
      .limit(500);

    if (salesError) {
      console.error('Error fetching sales:', salesError);
      return;
    }

    if (salesData) {
      const hasLimit = permissions?.includes('limit_sales_view');
      const limitPercentage = Number(storeSettings?.sales_view_percentage ?? 70);
      const filteredSalesData = hasLimit
        ? salesData.filter(s => (s.id % 100) < limitPercentage)
        : salesData;

      const formattedSales = filteredSalesData.map(s => ({
        ...s,
        productDetails: (s.items || []).map((i: any) => ({
          product_id: i.product_id,
          name: i.product_name,
          quantity: i.quantity,
          price: i.price,
          target: i.target,
          status: i.status,
          category: i.product?.category,
          notes: i.notes,
          cost: i.cost
        })),
        items: (s.items || []).length,
        id: s.id,
        orderNo: s.order_no,
        date: s.date,
        totalAmount: Number(s.total_amount || s.total || 0),
        paymentMethod: s.payment_method,
        status: s.status,
        waitingTime: (() => {
          if (s.waiting_time) return s.waiting_time;
          if (s.created_at && s.date && (s.status === 'Paid' || s.status === 'Completed')) {
            const diffMs = new Date(s.date).getTime() - new Date(s.created_at).getTime();
            if (diffMs > 0) {
              const mins = Math.floor(diffMs / 60000);
              const secs = Math.floor((diffMs % 60000) / 1000);
              if (mins === 0) return `${secs}d`;
              if (mins < 60) return `${mins}m ${secs}d`;
              const hours = Math.floor(mins / 60);
              return `${hours}j ${mins % 60}m`;
            }
          }
          return null;
        })(),
        customerName: s.customer_name,
        discount: Number(s.discount || 0),
        notes: s.notes,
        branchId: s.branch_id,
        waiterName: s.waiter_name,
        cashierName: s.cashier_name,
        tableNo: s.table_no,
        printCount: s.print_count || 0,
        lastPrintedAt: s.last_printed_at
      }));
      setSales(formattedSales);

      const pendingFromDB = filteredSalesData
        .filter(s => ['Pending', 'Paid', 'Preparing', 'Ready', 'Unpaid'].includes(s.status))
        .map(s => ({
          id: s.id,
          orderNo: s.order_no,
          date: s.date,
          tableNo: s.table_no || '-',
          waiterName: s.waiter_name || 'Kiosk',
          time: new Date(s.date).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
          productDetails: (s.items || []).map((i: any) => {
            const product = products.find(p => p.name === i.product_name);
            return {
              name: i.product_name,
              quantity: i.quantity,
              target: i.target || product?.target || 'Kitchen',
              status: i.status || 'Pending',
              notes: i.notes
            };
          }),
          items: (s.items || []).reduce((sum: number, i: any) => sum + (Number(i.quantity) || 0), 0),
          totalAmount: Number(s.total_amount || 0),
          paymentMethod: s.payment_method || 'Cash',
          status: s.status || 'Pending'
        }));

      setPendingOrders(prev => {
        const localOnlyOrders = prev.filter(p => typeof p.id === 'string' && (p.id as string).startsWith('HOLD-'));
        return [...localOnlyOrders, ...pendingFromDB];
      });
    }

    const { data: returnsData } = await supabase.from('sales_returns').select('*').order('created_at', { ascending: false });
    if (returnsData) {
      const hasLimit = permissions?.includes('limit_sales_view');
      const limitPercentage = Number(storeSettings?.sales_view_percentage ?? 70);
      const filteredReturnsData = hasLimit
        ? returnsData.filter(r => (Number(r.sale_id) % 100) < limitPercentage)
        : returnsData;

      setReturns(filteredReturnsData.map(r => ({
        ...r,
        id: r.id,
        returnNo: r.return_no,
        orderNo: r.sale_id,
        date: r.date,
        reason: r.reason,
        refundAmount: Number(r.refund_amount || 0),
        status: r.status
      })));
    }
  };

  useEffect(() => {
    fetchTransactions();
    const transactionChannels = [
      supabase.channel('sales_changes').on('postgres_changes', { event: '*', schema: 'public', table: 'sales' }, debouncedFetchTransactions).subscribe(),
      supabase.channel('sale_items_changes').on('postgres_changes', { event: '*', schema: 'public', table: 'sale_items' }, debouncedFetchTransactions).subscribe(),
      supabase.channel('returns_changes').on('postgres_changes', { event: '*', schema: 'public', table: 'sales_returns' }, debouncedFetchTransactions).subscribe(),
    ];
    return () => {
      transactionChannels.forEach(ch => ch.unsubscribe());
      if (fetchTransactionsDebounceRef.current) clearTimeout(fetchTransactionsDebounceRef.current);
    };
  }, [currentBranchId, permissions, storeSettings?.sales_view_percentage, loading]);

  // --- Accounting Integration ---
  const fetchAccounting = async () => {
    if (loading) return;
    const { data: accData } = await supabase.from('accounts').select('*').order('code');
    if (accData) setAccounts(accData);

    const { data: journalData } = await supabase.from('journal_entries').select('*').order('date', { ascending: false });
    
    const cleanupOrphans = async () => {
      if (!journalData) return;
      
      const orphanedIds: number[] = [];
      
      // 1. Precise Sync (via reference_id)
      const payrollReferenced = journalData.filter(j => j.source_type === 'payroll' && j.reference_id);
      const salesReferenced = journalData.filter(j => j.source_type === 'sale' && j.reference_id);

      if (payrollReferenced.length > 0) {
        const { data: activePayrolls } = await supabase.from('payrolls').select('id');
        const activeIds = new Set((activePayrolls || []).map(p => String(p.id)));
        payrollReferenced.forEach(j => {
          if (!activeIds.has(String(j.reference_id))) orphanedIds.push(j.id);
        });
      }

      if (salesReferenced.length > 0) {
        const { data: activeSales } = await supabase.from('sales').select('id');
        const activeIds = new Set((activeSales || []).map(s => String(s.id)));
        salesReferenced.forEach(j => {
          if (!activeIds.has(String(j.reference_id))) orphanedIds.push(j.id);
        });
      }

      // 2. Fuzzy Sync (via description - for OLD records without reference_id)
      const oldPayrollJournals = journalData.filter(j => !j.reference_id && (j.description?.startsWith('Gaji Karyawan:') || j.description?.startsWith('Potongan Gaji:')));
      if (oldPayrollJournals.length > 0) {
        const { data: currentPayrolls } = await supabase.from('payrolls').select('employee_name, period');
        const activeKeys = new Set((currentPayrolls || []).map(p => `${p.employee_name}|${p.period}`));
        
        oldPayrollJournals.forEach(j => {
          // Parse: "Gaji Karyawan: Name (Period)" or similar
          const match = j.description.match(/(?:Gaji Karyawan:|Potongan Gaji:) (.*) \((.*)\)/);
          if (match) {
            const [, name, period] = match;
            if (!activeKeys.has(`${name.trim()}|${period.trim()}`)) orphanedIds.push(j.id);
          }
        });
      }

      const oldSalesJournals = journalData.filter(j => !j.reference_id && (j.description?.startsWith('Penjualan INV-') || j.description?.startsWith('HPP Penjualan INV-')));
      if (oldSalesJournals.length > 0) {
        const { data: currentSales } = await supabase.from('sales').select('order_no');
        const activeOrders = new Set((currentSales || []).map(s => s.order_no));
        
        oldSalesJournals.forEach(j => {
          const match = j.description.match(/(?:Penjualan|HPP Penjualan) (INV-\d+)/);
          if (match) {
            const [, orderNo] = match;
            if (!activeOrders.has(orderNo)) orphanedIds.push(j.id);
          }
        });
      }

      if (orphanedIds.length > 0) {
        console.log(`Cleaning up ${orphanedIds.length} orphaned/persistent ghost journal entries...`);
        const { error: delError } = await supabase.from('journal_entries').delete().in('id', orphanedIds);
        if (!delError) {
          // Re-fetch clean data and update state
          const { data: cleanData } = await supabase.from('journal_entries').select('*').order('date', { ascending: false });
          processJournalData(cleanData);
        }
      }
    };

    const processJournalData = (data: any[] | null) => {
      if (data) {
        const hasLimit = permissions?.includes('limit_sales_view');
        const limitPercentage = Number(storeSettings?.sales_view_percentage ?? 70);
        const filteredJournalData = hasLimit
          ? data.filter(j => {
              if (j.source_type === 'sale' && j.reference_id) {
                return (Number(j.reference_id) % 100) < limitPercentage;
              }
              return true;
            })
          : data;

        setJournalEntries(filteredJournalData.map(j => ({
          ...j,
          debitAccount: j.debit_account,
          creditAccount: j.credit_account,
          amount: Number(j.amount)
        })));
      }
    };

    processJournalData(journalData);
    cleanupOrphans(); // Run in background after initial render
  };

  useEffect(() => {
    fetchAccounting();
    const accountingChannels = [
      supabase.channel('accounts_changes').on('postgres_changes', { event: '*', schema: 'public', table: 'accounts' }, fetchAccounting).subscribe(),
      supabase.channel('journal_changes').on('postgres_changes', { event: '*', schema: 'public', table: 'journal_entries' }, fetchAccounting).subscribe(),
    ];
    return () => {
      accountingChannels.forEach(ch => ch.unsubscribe());
    };
  }, [loading, permissions, storeSettings?.sales_view_percentage]);

  // --- Employees Integration ---
  const fetchEmployees = async () => {
    if (!currentBranchId) return;

    const branchIdNum = Number(currentBranchId); // [FIX] Ensure numeric comparison
    const { data: empData } = await supabase.from('employees').select('*').eq('branch_id', branchIdNum).order('name');
    if (empData) {
      setEmployees(empData.map(e => ({
        ...e,
        joinDate: e.join_date,
        offDays: e.off_days || []
      })));
    }

    const { data: deptData } = await supabase.from('departments').select('*').order('name');
    if (deptData) setDepartments(deptData);
  };

  useEffect(() => {
    fetchEmployees();
    const employeeChannels = [
      supabase.channel('employees_changes').on('postgres_changes', { event: '*', schema: 'public', table: 'employees' }, fetchEmployees).subscribe(),
      supabase.channel('departments_changes').on('postgres_changes', { event: '*', schema: 'public', table: 'departments' }, fetchEmployees).subscribe(),
    ];
    return () => {
      employeeChannels.forEach(ch => ch.unsubscribe());
    };
  }, [currentBranchId]);





  // --- Realtime Order Notifications for Cashier (Restored & Modified) ---
  // --- Realtime Order Notifications & Sync ---
  useEffect(() => {
    if (!currentBranchId || loading) return;

    const channel = supabase
      .channel('sales_realtime_sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'sales', filter: `branch_id=eq.${currentBranchId}` },
        async (payload) => {
          console.log('Realtime: Sale Event Detected', payload.eventType, payload.new);
          const newOrder = payload.new as any;
          const oldOrder = payload.old as any;

          if (payload.eventType === 'DELETE') {
            setSales(prev => prev.filter(s => s.id !== oldOrder.id));
            setPendingOrders(prev => prev.filter(o => o.id !== oldOrder.id));
            return;
          }

          // [RACE CONDITION FIX] Wait a bit for items to be inserted/updated in DB before fetching
          await new Promise(resolve => setTimeout(resolve, 1000));

          const { data: items, error } = await supabase
            .from('sale_items')
            .select(`
              *,
              product:product_id(category)
            `)
            .eq('sale_id', newOrder.id);

          if (error) {
            console.error('Error fetching realtime items:', error);
            return;
          }

          // Format to SalesOrder
          const formattedSale: SalesOrder = {
            id: newOrder.id,
            orderNo: newOrder.order_no,
            date: newOrder.date,
            items: items ? items.length : 0,
            productDetails: items?.map((i: any) => ({
              name: i.product_name,
              quantity: i.quantity,
              price: i.price,
              category: i.product?.category,
              isManual: false
            })) || [],
            subtotal: newOrder.subtotal,
            discount: newOrder.discount,
            totalAmount: newOrder.total_amount,
            paymentMethod: newOrder.payment_method,
            status: newOrder.status,
            tableNo: newOrder.table_no,
            customerName: newOrder.customer_name,
            branchId: newOrder.branch_id,
            waiterName: newOrder.waiter_name,
            syncStatus: 'synced',
            waitingTime: 'Baru'
          };

          // Update Sales State (Handles both INSERT and UPDATE)
          setSales(prev => {
            const hasLimit = permissions?.includes('limit_sales_view');
            const limitPercentage = Number(storeSettings?.sales_view_percentage ?? 70);
            const isAllowed = !hasLimit || (Number(formattedSale.id) % 100) < limitPercentage;

            const index = prev.findIndex(s => s.id === formattedSale.id);
            if (index !== -1) {
              if (isAllowed) {
                const updated = [...prev];
                updated[index] = formattedSale;
                return updated;
              } else {
                return prev.filter(s => s.id !== formattedSale.id);
              }
            }
            return isAllowed ? [formattedSale, ...prev] : prev;
          });

          // Update Pending Orders
          const isPending = ['Pending', 'Paid', 'Preparing', 'Ready', 'Unpaid'].includes(formattedSale.status);
          if (isPending) {
            setPendingOrders(prev => {
              const hasLimit = permissions?.includes('limit_sales_view');
              const limitPercentage = Number(storeSettings?.sales_view_percentage ?? 70);
              const isAllowed = !hasLimit || (Number(formattedSale.id) % 100) < limitPercentage;

              const index = prev.findIndex(o => o.id === formattedSale.id);
              if (index !== -1) {
                if (isAllowed) {
                  const updated = [...prev];
                  updated[index] = formattedSale;
                  return updated;
                } else {
                  return prev.filter(o => o.id !== formattedSale.id);
                }
              }
              return isAllowed ? [formattedSale, ...prev] : prev;
            });
          } else {
            setPendingOrders(prev => prev.filter(o => o.id !== formattedSale.id));
          }

          if (payload.eventType === 'UPDATE') return; // Skip auto-open for updates to avoid re-triggering

          const isPaidCompleted = (newOrder.status === 'Paid' || newOrder.status === 'Completed'); 
          const isMyOwnOrder = newOrder.id === lastProcessedOrderIdRef.current;
          
          // [REFINED] Robust Kiosk Detection
          const isKioskOrder = (newOrder.status === 'Unpaid' || newOrder.status === 'Pending') && 
                              (!newOrder.waiter_name || 
                               newOrder.waiter_name === 'Kiosk' || 
                               newOrder.waiter_name === 'User Display' ||
                               newOrder.waiter_name === 'Self-Service Kiosk');
          
          const shouldSuppress = true; // Always suppress for web version to avoid interruptions as requested
          
          // Auto-open for NEW External Orders (Waitress/Display/Admin)
          if (!isPaidCompleted && !isMyOwnOrder && (newOrder.status === 'Pending' || newOrder.status === 'Unpaid')) {
            if (shouldSuppress) {
              console.log('[Auto-Open] Suppression active. Skipping auto-open for web cashier.');
              return;
            }

            const targetTable = newOrder.table_no || newOrder.tableNo;

            console.log('[Auto-Open] Opening cashier for table:', targetTable);
            setIsCashierOpen(true);
            setAutoOpenSaleId(newOrder.id);
            setAutoOpenPayment(false); 

            if (targetTable) {
              setAutoSelectedTable(String(targetTable));
            } else {
              setAutoSelectedTable('');
            }

            toast.success(`Order Masuk Meja ${targetTable || 'Baru'}`);
          }
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentBranchId, loading, role]);

  // --- Attendance Integration ---
  const fetchAttendance = async () => {
    try {
      // 1. Fetch raw attendance logs first (Independence)
      const { data, error } = await supabase.from('attendance_logs').select('*').order('created_at', { ascending: false });
      if (error) {
        console.error('Core Attendance Fetch Failed:', error);
        return;
      }

      // 2. Fetch branch names for metadata (Optional failure)
      const { data: bData } = await supabase.from('branches').select('id, name');

      if (Array.isArray(data)) {
        setAttendanceLogs(data.map(log => {
          const branch = bData?.find(b => b.id === log.branch_id);
          return {
            ...log,
            employeeName: log.employee_name,
            checkIn: log.check_in,
            checkOut: log.check_out,
            branchName: branch?.name || `Branch ${log.branch_id || '?'}`
          };
        }));
      }
    } catch (err: any) {
      console.error('Critical Fetch Error:', err);
    }
  };

  useEffect(() => {
    fetchAttendance();
    const subscription = supabase.channel('attendance_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'attendance_logs' }, () => {
        fetchAttendance();
      })
      .subscribe();

    return () => { 
      supabase.removeChannel(subscription);
    };
  }, []);


  // --- Payroll Integration ---
  const fetchPayroll = async () => {
    try {
      const { data, error } = await supabase.from('payrolls').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      if (Array.isArray(data)) {
        setPayrollData(data.map(p => ({
          ...p,
          employeeName: p.employee_name,
          basicSalary: p.basic_salary,
          paymentDate: p.payment_date,
        })));
      }
    } catch (err: any) {
      console.error('Fetch Payroll Error:', err);
    }
  };

  useEffect(() => {
    fetchPayroll();
    const sub = supabase.channel('payroll_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payrolls' }, fetchPayroll)
      .subscribe();

    return () => { sub.unsubscribe(); };
  }, []);

  // --- Performance Evaluations Integration ---
  const fetchPerformanceEvaluations = async () => {
    if (!currentBranchId) return;
    const { data } = await supabase
      .from('performance_evaluations')
      .select('*')
      .eq('branch_id', Number(currentBranchId))
      .order('evaluation_date', { ascending: false });
    if (Array.isArray(data)) setPerformanceEvaluations(data);
  };

  useEffect(() => {
    fetchPerformanceEvaluations();
    const sub = supabase.channel('performance_eval_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'performance_evaluations' }, fetchPerformanceEvaluations)
      .subscribe();
    return () => { sub.unsubscribe(); };
  }, [currentBranchId]);

  const handlePayrollAction = async (action: 'create' | 'update' | 'delete', data: any) => {
    try {
      if (action === 'create') {
        const { id, employeeName, basicSalary, paymentDate, receipt_header, receipt_logo, ...rest } = data;
        const emp = employees.find(e => e.name === employeeName);
        const payload = {
          ...rest,
          employee_name: employeeName,
          employee_id: emp?.id,
          basic_salary: basicSalary,
          payment_date: paymentDate
        };
        // [NEW] Accounting Integration for Create
        if (payload.status === 'Paid') {
          const { data: inserted, error: insertError } = await supabase.from('payrolls').insert([payload]).select().single();
          if (insertError) throw insertError;

          const totalAmount = Number(basicSalary) + Number(rest.allowance || 0) + Number(rest.overtime || 0) - Number(rest.deduction || 0);

          await supabase.from('journal_entries').insert([{
            date: new Date().toISOString(),
            description: `Gaji Karyawan: ${employeeName} (${rest.period || ''})`,
            debit_account: '502',
            credit_account: '101',
            amount: totalAmount,
            reference_id: String(inserted.id),
            source_type: 'payroll'
          }]);

          const deductionAmount = Number(rest.deduction || 0);
          if (deductionAmount > 0) {
            await supabase.from('journal_entries').insert([{
              date: new Date().toISOString(),
              description: `Potongan Gaji: ${employeeName}`,
              debit_account: '502',
              credit_account: '402',
              amount: deductionAmount,
              reference_id: String(inserted.id),
              source_type: 'payroll'
            }]);
          }
          toast.success('Gaji berhasil dibuat & dicatat');
        } else {
            const { error } = await supabase.from('payrolls').insert([payload]);
            if (error) throw error;
            toast.success('Gaji berhasil dibuat');
        }
        toast.success('Gaji berhasil dibuat');

        // [NEW] Auto-redirect to Accounting to verify posting
        if (payload.status === 'Paid') {
          setTimeout(() => setActiveModule('accounting'), 1500);
        }

      } else if (action === 'update') {
        const { id, employeeName, basicSalary, paymentDate, receipt_header, receipt_logo, ...rest } = data;
        const payload = {
          ...rest,
          employee_name: employeeName,
          basic_salary: basicSalary,
          payment_date: paymentDate
        };
        const { error } = await supabase.from('payrolls').update(payload).eq('id', id);
        if (error) throw error;

        // [NEW] Accounting Integration: Auto-Journal if Paid
        if (payload.status === 'Paid') {
          // Check for existing journal to avoid duplicates (Optional but recommended)
          // For now, simpler: Just insert.
          const totalAmount = Number(basicSalary) + Number(rest.allowance || 0) - Number(rest.deduction || 0);

          await supabase.from('journal_entries').insert([{
            date: new Date().toISOString(),
            description: `Gaji Karyawan: ${employeeName} (${rest.period || ''})`,
            debit_account: '502', // Beban Gaji
            credit_account: '101', // Kas
            amount: totalAmount
          }]);

          // Deduction Journal Entry
          const deductionAmount = Number(rest.deduction || 0);
          if (deductionAmount > 0) {
            await supabase.from('journal_entries').insert([{
              date: new Date().toISOString(),
              description: `Potongan Gaji: ${employeeName}`,
              debit_account: '502', // Beban Gaji (Debit full)
              credit_account: '402', // Pendapatan Lain-lain (Credit allocation)
              amount: deductionAmount
            }]);
          }
        }

        toast.success('Gaji berhasil diupdate & dicatat ke Jurnal');

        // [NEW] Auto-redirect to Accounting to verify posting
        if (payload.status === 'Paid') {
          setTimeout(() => setActiveModule('accounting'), 1500); // Delay slightly for toast visibility
        }

      } else if (action === 'delete') {
        // [NEW] Sync Deletion to Accounting
        // 1. Primary delete via reference_id
        const { error: refError } = await supabase.from('journal_entries').delete().eq('reference_id', String(data.id)).eq('source_type', 'payroll');
        if (refError) console.warn('Ref delete error:', refError);
        
        // 2. Fallback delete for older records via description (Aggressive cleaning)
        if (data.employee_name || data.employeeName) {
          const name = data.employee_name || data.employeeName;
          // Clean both salary and deduction entries
          await supabase.from('journal_entries').delete().ilike('description', `%Gaji%${name}%`);
          await supabase.from('journal_entries').delete().ilike('description', `%Potongan%${name}%`);
        }

        const { error } = await supabase.from('payrolls').delete().eq('id', data.id);
        if (error) throw error;
        toast.success('Gaji berhasil dihapus & catatan akuntansi dibersihkan');
        fetchAccounting(); // Ensure UI updates
      }
    } catch (err: any) {
      toast.error('Error Payroll: ' + err.message);
    }
  };

  const handleAttendanceLog = async (logData: any, action: 'create' | 'update' | 'delete' = 'create') => {
    try {
      if (action === 'delete') {
        const { error } = await supabase.from('attendance_logs').delete().eq('id', logData.id);
        if (error) throw error;
        toast.success('Riwayat absensi dihapus');
        return;
      }

      const employee = employees.find(e => e.name === logData.employeeName);
      const payload = {
        employee_id: employee?.id || logData.employee_id,
        employee_name: logData.employeeName || logData.employee_name,
        branch_id: currentBranchId ? Number(currentBranchId) : (employee?.branch_id || logData.branch_id),
        date: logData.date,
        check_in: logData.checkIn || logData.check_in,
        check_out: logData.checkOut || logData.check_out,
        status: logData.status || 'Present'
      };

      if (action === 'update' || (logData.id && !logData.isNew)) {
        const { error } = await supabase.from('attendance_logs')
          .update(payload)
          .eq('id', logData.id);
        if (error) throw error;
        toast.success(`Data absensi diperbarui`);
      } else {
        // [Part 22] Verify persistence with .select()
        const { data, error } = await supabase.from('attendance_logs').insert([payload]).select();
        if (error) throw error;
        if (!data || data.length === 0) {
          throw new Error('Database menerima data tapi gagal menyimpannya ke tabel permanen.');
        }
        toast.success(`Absensi berhasil dicatat (DB ID: ${data[0].id}, Branch: ${data[0].branch_id})`);
        fetchAttendance(); // Immediate re-fetch to sync
      }
    } catch (err: any) {
      console.error('Attendance error:', err);
      toast.error('Gagal memproses absensi: ' + err.message);
    }
  };

  // Generic CRUD Handler
  const syncPurchaseWithAccounting = async (po: any) => {
    // 1. Journal Entry
    let creditAcc = po.credit_account;
    let debitAcc = po.debit_account || '102'; // Default Persediaan Bahan Baku
    const method = (po.payment_method || '').toLowerCase();
    
    // Fallback logic ONLY if credit account wasn't passed by the frontend
    if (!creditAcc) {
      if (method.includes('transfer') || method.includes('bank')) creditAcc = '101';
      else if (method.includes('hutang') || method.includes('credit') || method.includes('utang')) creditAcc = '201';
      else if (method.includes('kecil') || method.includes('petty')) creditAcc = '101';
      else creditAcc = '101';
    }

    // Avoid duplicates or update existing
    const { data: existing } = await supabase.from('journal_entries')
      .select('id')
      .ilike('description', `Pembelian%${po.purchase_no}%`)
      .maybeSingle();

    if (!existing) {
      await supabase.from('journal_entries').insert([{
        date: po.date || formatLocalDateForInput(new Date()),
        description: `Pembelian Bahan: ${po.purchase_no || ''} (${po.supplier_name || ''}) - ${po.payment_method || 'Tunai'}`,
        debit_account: debitAcc,
        credit_account: creditAcc,
        amount: po.total_amount,
        reference_id: String(po.id),
        source_type: 'purchase'
      }]);
    } else {
      console.log('Journal already exists for PO, updating accounts...', po.purchase_no);
      await supabase.from('journal_entries').update({
        debit_account: debitAcc,
        credit_account: creditAcc,
        amount: po.total_amount,
        description: `Pembelian Bahan: ${po.purchase_no || ''} (${po.supplier_name || ''}) - ${po.payment_method || 'Tunai'}`
      }).eq('id', existing.id);
    }

    // 2. Petty Cash Integration
    if (po.payment_method === 'Kas Kecil') {
      try {
        const activeSession = await PettyCashService.getActiveSession(po.branch_id);
        if (activeSession) {
          await PettyCashService.addTransaction({
            session_id: activeSession.id,
            type: 'SPEND',
            amount: po.total_amount,
            description: `Pembelian: ${po.purchase_no}`,
            reference_type: 'purchase',
            reference_id: po.purchase_no
          });
          toast.success('Saldo Kas Kecil terpotong otomatis');
        } else {
          toast.warning('Pembelian "Kas Kecil" berhasil, namun tidak ada sesi Kas Kecil aktif untuk memotong saldo.');
        }
      } catch (pcErr) {
        console.error('Petty Cash Sync Error:', pcErr);
      }
    }

    await supabase.from('purchases').update({ is_synced: true }).eq('id', po.id);
  };
  
  const syncPurchaseWithStock = async (po: any) => {
    try {
      console.log('[StockSync] Starting sync for PO:', po.purchase_no, po);
      const items = po.items_list || po.itemsList || [];
      
      if (items.length === 0) {
        console.warn('[StockSync] No items found in this purchase to sync.');
        toast.error(`PO ${po.purchase_no} tidak memiliki daftar item untuk disinkronkan ke stok.`);
        return;
      }

      let updatedProductsCount = 0;
      let updatedIngredientsCount = 0;

      for (const item of items) {
        const idToSync = item.itemId || item.id;
        
        if (typeof idToSync === 'string' && idToSync.startsWith('manual-')) {
          console.log('[StockSync] Skipping manual item:', item.name);
          continue;
        }

        const numericId = Number(idToSync);
        if (isNaN(numericId) || !numericId) continue;

        const itemType = item.type; // 'product' | 'ingredient'
        const addQty = Number(item.quantity) || 0;
        const buyPrice = Number(item.price) || 0;
        
        console.log(`[StockSync] Syncing ${item.name} (ID: ${numericId}, Type: ${itemType})`);

        // PRIORITY 1: Update as Ingredient (to ensure Stock Card / Movement is recorded)
        if (!itemType || itemType === 'ingredient') {
          const { data: ingredient } = await supabase.from('ingredients').select('id, current_stock, name').eq('id', numericId).maybeSingle();
          if (ingredient) {
            updatedIngredientsCount++;
            
            // IDEMPOTENCY CHECK: Only add stock and record movement if not already recorded for this PO
            const { data: existingMove } = await supabase.from('stock_movements')
              .select('id')
              .eq('ingredient_id', ingredient.id)
              .eq('reason', `Pembelian PO: ${po.purchase_no}`)
              .maybeSingle();

            if (!existingMove) {
              const newStock = (Number(ingredient.current_stock) || 0) + addQty;
              await supabase.from('ingredients').update({ 
                current_stock: newStock,
                cost_per_unit: buyPrice,
                last_updated: new Date()
              }).eq('id', ingredient.id);

              toast.success(`Stok Bahan: ${item.name} +${addQty}`);

              // Record movement for Stock Card
              await supabase.from('stock_movements').insert([{
                ingredient_id: ingredient.id,
                ingredient_name: item.name,
                branch_id: po.branch_id,
                type: 'IN',
                quantity: addQty,
                unit: item.unit || 'pcs',
                reason: `Pembelian PO: ${po.purchase_no}`,
                user: profileName || user?.user_metadata?.name || 'System'
              }]);

              // Sync to Products (Bottleneck for recipes, or direct 1:1 match)
              await syncProductsByIngredient(ingredient.id);

              // Update product cost ONLY if product name matches ingredient name exactly and has no composite recipe
              const { data: exactProd } = await supabase.from('products').select('id').eq('name', ingredient.name).maybeSingle();
              if (exactProd) {
                const { count } = await supabase.from('product_recipes').select('*', { count: 'exact', head: true }).eq('product_id', exactProd.id);
                if (!count || count === 0) {
                  await supabase.from('products').update({ cost: buyPrice }).eq('id', exactProd.id);
                }
              }
            } else {
              console.log(`[StockSync] Item ${item.name} already synced for this PO, skipping stock update.`);
            }
            continue; // Successfully processed as ingredient
          }
        }

        // PRIORITY 2: Update as Product directly if not an ingredient
        if (!itemType || itemType === 'product') {
          const { data: product } = await supabase.from('products').select('id, stock').eq('id', numericId).maybeSingle();
          if (product) {
            const newStock = (Number(product.stock) || 0) + addQty;
            await supabase.from('products').update({ 
              stock: newStock,
              cost: buyPrice
            }).eq('id', product.id);
            updatedProductsCount++;
            toast.success(`Stok Produk: ${item.name} +${addQty}`);
          }
        }
      }

      if (currentBranchId) fetchBranchData(currentBranchId);
      
    } catch (err) {
      console.error('[StockSync] Critical error during purchase sync:', err);
      toast.error('Gagal memperbarui stok otomatis dari pembelian');
    }
  };

  const handleMasterDataCRUD = async (
    table: string,
    action: 'create' | 'update' | 'delete',
    data: any
  ) => {
    console.log(`[MasterCRUD] Action: ${action} Table: ${table}`, data);
    try {
      if (action === 'create') {
        const { id, ...payload } = data; // Strip ID for auto-generation

        // [CLEANUP] Remove UI fields that should not go to DB
        const uiFields = ['custom_journal', 'debit_account', 'credit_account'];
        uiFields.forEach(f => delete (payload as any)[f]);

        // Inject branch_id for branch-specific tables managed by this generic handler
        if (table === 'purchases') {
          (payload as any).branch_id = currentBranchId;
        }

        const { data: insertedData, error } = await supabase.from(table).insert([payload]).select().single();
        if (error) throw error;
        toast.success(`Data berhasil ditambahkan`);

        // [NEW] Accounting & Stock Integration for New Purchases
        if (table === 'purchases' && insertedData?.status === 'Completed' && !insertedData?.is_synced) {
          console.log('[MasterCRUD] New Completed Purchase detected, syncing...');
          const poDataForSync = { ...insertedData, custom_journal: data.custom_journal, debit_account: data.debit_account, credit_account: data.credit_account };
          await syncPurchaseWithAccounting(poDataForSync);
          await syncPurchaseWithStock(insertedData);
        }
        return insertedData;
      } else if (action === 'update') {
        const { id, ...payload } = data;

        // [CLEANUP] Remove any UI-only fields that might have leaked from the frontend
        const uiFields = ['isFirst', 'rowSpan', 'itemName', 'itemQty', 'itemPrice', 'itemUnit', 'custom_journal', 'debit_account', 'credit_account'];
        uiFields.forEach(f => delete (payload as any)[f]);

        // [NEW] Bulk Sync Logic for Accounting
        if (table === 'purchases' && payload.status === 'Completed') {
          const { data: existingPO } = await supabase.from('purchases').select('is_synced').eq('id', id).single();
          if (!existingPO?.is_synced) {
            console.log(`[MasterCRUD] Manual sync triggered for PO ${payload.purchase_no}`);
            const poDataForSync = { ...payload, id, debit_account: data.debit_account, credit_account: data.credit_account };
            await syncPurchaseWithAccounting(poDataForSync);
            await syncPurchaseWithStock({ id, ...payload });
          } else {
            // Already synced, but maybe they want to update the journal entry?
            const { data: existingJournal } = await supabase.from('journal_entries').select('id').ilike('description', `Pembelian%${payload.purchase_no}%`).maybeSingle();
            if (existingJournal && (data.debit_account || data.credit_account)) {
                await supabase.from('journal_entries').update({
                    debit_account: data.debit_account || '102',
                    credit_account: data.credit_account || '101',
                    amount: payload.total_amount
                }).eq('id', existingJournal.id);
            }
          }
        } else if (table === 'purchases' && id === 'SYNC_ALL') {
          console.log('[MasterCRUD] Aggressive Global Sync Initiated...');
          const { data: allPurchases, error: fetchErr } = await supabase
            .from('purchases')
            .select('*'); // Take everything for analysis
          
          if (fetchErr) {
            toast.error('Koneksi Gagal: ' + fetchErr.message);
            return;
          }

          if (allPurchases && allPurchases.length > 0) {
            let syncCount = 0;
            let skippedCount = 0;
            
            for (const po of allPurchases) {
              const status = (po.status || '').toLowerCase();
              const isFinal = ['completed', 'selesai', 'paid', 'paid', 'success', 'settlement'].includes(status);
              
              if (!isFinal || (Number(po.total_amount) <= 0)) {
                skippedCount++;
                continue;
              }

              // Check if already in journal (Double check by PO No)
              const { data: existing } = await supabase.from('journal_entries')
                .select('id')
                .ilike('description', `%${po.purchase_no}%`)
                .maybeSingle();

              if (!existing) {
                try {
                  await syncPurchaseWithAccounting(po);
                  syncCount++;
                } catch (syncErr) {
                  console.error('Sync error for PO:', po.purchase_no, syncErr);
                }
              }
            }
            
            if (syncCount > 0) {
              toast.success(`${syncCount} Data Pembelian Baru BERHASIL dibukukan ke Neraca!`);
            } else {
              toast.info(`Semua data sudah sinkron. (${skippedCount} data diabaikan karena status bukan 'Selesai')`);
            }
          } else {
            toast.warning('Database Pembelian Bapak masih kosong.');
          }
          
          if (currentBranchId) fetchAccounting(); 
          return;
        }

        const { error } = await supabase.from(table).update(payload).eq('id', id);
        if (error) throw error;

        // [NEW] Accounting & Stock Integration for Updated Purchases
        if (table === 'purchases') {
          const statusLower = String(data.status || '').trim().toLowerCase();
          console.log('[MasterCRUD] Checking purchase sync. Target Status: completed, Actual:', statusLower);
          
          if (statusLower === 'completed') {
            // Fetch full purchase data for journaling & stock sync
            const { data: po, error: fetchErr } = await supabase.from('purchases').select('*').eq('id', data.id).single();
            
            if (fetchErr) {
              console.error('[MasterCRUD] Error fetching PO for sync:', fetchErr);
              toast.error('Gagal mengambil data PO untuk sinkronisasi');
            } else if (po) {
              console.log('[MasterCRUD] Triggering sync for PO:', po.purchase_no);
              const syncToastId = toast.loading(`Sedang sinkronisasi PO ${po.purchase_no}...`);
              try {
                // If it was already synced, we might want to warn, but for now let's just re-sync 
                // to catch any newly added items from the edit.
                const poDataForSync = { ...po, debit_account: data.debit_account, credit_account: data.credit_account };
                await syncPurchaseWithAccounting(poDataForSync);
                await syncPurchaseWithStock(po);
                toast.success(`PO ${po.purchase_no} berhasil disinkronkan ke Stok & Akuntansi`, { id: syncToastId });
              } catch (syncErr: any) {
                console.error('[MasterCRUD] Sync Error:', syncErr);
                toast.error(`Gagal sinkronisasi otomatis: ${syncErr.message}`, { id: syncToastId });
              }
            }
          }
        }
        
        toast.success(`Data berhasil diperbarui`);
        return true;
      } else if (action === 'delete') {
        // [NEW] Sync Deletion to Accounting
        if (table === 'purchases') {
          await supabase.from('journal_entries').delete().eq('reference_id', String(data.id)).eq('source_type', 'purchase');
        }

        // [MODIFIED] Archive fallback for products to prevent FK conflicts
        const { error } = await supabase.from(table).delete().eq('id', data.id);
        
        if (error) {
          if (table === 'products' && error.code === '23503') {
            console.log('Product still referenced, archiving instead of deletion...');
            const { error: archiveError } = await supabase
              .from('products')
              .update({ is_sellable: false })
              .eq('id', data.id);
            
            if (archiveError) throw archiveError;
            toast.success(`Produk diarsipkan karena memiliki riwayat stok/penjualan`);
            return true;
          }
          throw error;
        }
        toast.success(`Data berhasil dihapus`);
        return true;
      }
    } catch (err: any) {
      console.error(`Error ${action} ${table}:`, err);
      const detail = err.details || err.hint || '';
      toast.error(`Gagal memproses data: ${err.message} ${detail ? '(' + detail + ')' : ''}`);
      throw err;
    }
  };

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Load data from localStorage
    const safeLoad = (key: string, setter: (data: any) => void, fallback?: any) => {
      const item = localStorage.getItem(key);
      if (item) {
        try {
          setter(JSON.parse(item));
        } catch (e) {
          console.error(`Failed to parse ${key}`, e);
          if (fallback) setter(fallback);
        }
      } else if (fallback) {
        setter(fallback);
      }
    };

    safeLoad('winpos_sales', setSales, INITIAL_SALES);
    safeLoad('winpos_returns', setReturns);

    // Load other master data
    safeLoad('winpos_employees', setEmployees);
    safeLoad('winpos_departments', setDepartments);
    safeLoad('winpos_ingredients', setInventoryIngredients);
    safeLoad('winpos_inventory_history', setInventoryHistory);
    safeLoad('winpos_categories', setCategories);
    safeLoad('winpos_units', setUnits);
    safeLoad('winpos_brands', setBrands);
    safeLoad('winpos_products', setProducts);
    safeLoad('winpos_contacts', setContacts);
    safeLoad('winpos_pending_orders', setPendingOrders);

    // Load saved branch from localStorage
    const savedBranchId = localStorage.getItem('winpos_current_branch');
    if (savedBranchId) {
      setCurrentBranchId(savedBranchId);
    } else if (!currentBranchId && branches.length > 0) {
      // Auto-select first branch if none selected and branches exist
      setCurrentBranchId(String(branches[0].id));
    }


    // const savedReceipt = localStorage.getItem('winpos_receipt_settings'); // Removed
    // if (savedReceipt) setReceiptSettings(JSON.parse(savedReceipt));

    // Network status listeners
    // Network status listeners
    const handleOnline = () => {
      const forced = localStorage.getItem('force_offline') === 'true';
      if (!forced) setIsOnline(true);
    };
    const handleOffline = () => setIsOnline(false);

    // Listen to custom force_offline updates (from Settings)
    const handleForceOfflineChange = () => {
      const forced = localStorage.getItem('force_offline') === 'true';
      setIsOnline(!forced && navigator.onLine);
    };
    window.addEventListener('storage', handleForceOfflineChange);
    // We might need a custom event if storage event doesn't fire on same window
    window.addEventListener('force-offline-change', handleForceOfflineChange);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowUserMenu(false);
      }
    }

    document.addEventListener('mousedown', handleClickOutside);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('storage', handleForceOfflineChange);
      window.removeEventListener('force-offline-change', handleForceOfflineChange);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Save to localStorage whenever sales or returns change
  useEffect(() => {
    if (sales.length > 0) {
      localStorage.setItem('winpos_sales', JSON.stringify(sales));
    }
  }, [sales]);

  useEffect(() => {
    if (returns.length > 0) localStorage.setItem('winpos_returns', JSON.stringify(returns));
  }, [returns]);

  // [NEW] Handle Table Direct Link (from Mobile Redirect) - Run after data is loaded
  useEffect(() => {
    // Only run once when component mounts and branch is set
    if (!currentBranchId || urlParamProcessed || loading) return;

    const lowerRole = role?.toLowerCase() || '';
    const isManager = lowerRole === 'admin' || lowerRole === 'administrator' || lowerRole === 'owner' || lowerRole === 'admin kantor';
    if (isManager) return; // [FIX] Prevents Cashier loop for Admin roles on page load

    const params = new URLSearchParams(window.location.search);
    const tableParam = params.get('table');

    if (tableParam) {
      console.log('[URL Param] Detected Table Link:', tableParam);
      console.log('[URL Param] Current Branch:', currentBranchId);
      console.log('[URL Param] Sales Count:', sales.length);

      // Mark as processed immediately to prevent multiple runs
      setUrlParamProcessed(true);

      // Small delay to ensure data is fully loaded
      setTimeout(() => {
        console.log('[URL Param] Opening cashier for table:', tableParam);
        setAutoSelectedTable(tableParam);
        setIsCashierOpen(true);
        toast.success(`Membuka Kasir untuk Meja ${tableParam}`);

        // Clean up URL after opening cashier
        window.history.replaceState({}, '', window.location.pathname);
      }, 1000); // Increased to 1 second for better reliability
    }
  }, [currentBranchId, urlParamProcessed, loading, role]); // Run when branch is set

  // Persist all other states
  useEffect(() => { localStorage.setItem('winpos_employees', JSON.stringify(employees)); }, [employees]);
  useEffect(() => { localStorage.setItem('winpos_departments', JSON.stringify(departments)); }, [departments]);
  useEffect(() => { localStorage.setItem('winpos_ingredients', JSON.stringify(inventoryIngredients)); }, [inventoryIngredients]);
  useEffect(() => { localStorage.setItem('winpos_inventory_history', JSON.stringify(inventoryHistory)); }, [inventoryHistory]);
  useEffect(() => { localStorage.setItem('winpos_categories', JSON.stringify(categories)); }, [categories]);
  useEffect(() => { localStorage.setItem('winpos_units', JSON.stringify(units)); }, [units]);
  useEffect(() => { localStorage.setItem('winpos_brands', JSON.stringify(brands)); }, [brands]);
  useEffect(() => { localStorage.setItem('winpos_products', JSON.stringify(products)); }, [products]);
  useEffect(() => { localStorage.setItem('winpos_contacts', JSON.stringify(contacts)); }, [contacts]);
  useEffect(() => { localStorage.setItem('winpos_pending_orders', JSON.stringify(pendingOrders)); }, [pendingOrders]);

  // Persist currentBranchId to localStorage
  useEffect(() => {
    if (currentBranchId) {
      localStorage.setItem('winpos_current_branch', currentBranchId);
    }
  }, [currentBranchId]);

  // Sync receipt settings to PrinterService
  useEffect(() => {
    if (storeSettings) {
      printerService.setTemplate({
        header: storeSettings.receipt_header,
        address: storeSettings.address,
        footer: storeSettings.receipt_footer,
        paperWidth: storeSettings.receipt_paper_width,
        showDate: storeSettings.show_date,
        showWaiter: storeSettings.show_waiter,
        showTable: storeSettings.show_table,
        showCustomerName: storeSettings.show_customer_name,
        showCustomerStatus: storeSettings.show_customer_status,
        showCashierName: storeSettings.show_cashier_name ?? true,
        showLogo: storeSettings.show_logo,
        logoUrl: storeSettings.receipt_logo_url,
        // Kitchen Specifics
        kitchenHeader: storeSettings.kitchen_header,
        kitchenFooter: storeSettings.kitchen_footer,
        kitchenShowTable: storeSettings.kitchen_show_table,
        kitchenShowWaiter: storeSettings.kitchen_show_waiter,
        kitchenShowDate: storeSettings.kitchen_show_date,
        kitchenShowCashier: storeSettings.kitchen_show_cashier,
        // Bar Specifics
        barHeader: storeSettings.bar_header,
        barFooter: storeSettings.bar_footer,
        barShowTable: storeSettings.bar_show_table,
        barShowWaiter: storeSettings.bar_show_waiter,
        barShowDate: storeSettings.bar_show_date,
        barShowCashier: storeSettings.bar_show_cashier,
      });
    }
  }, [storeSettings]);

  // Background Sync Effect
  useEffect(() => {
    const syncData = async () => {
      if (!isOnline) return;

      const pendingSales = sales.filter(s => s.syncStatus === 'pending');
      // returns logic if needed, simplfied for now to focus on Sales as per user complaint
      // const pendingReturns = returns.filter(r => r.syncStatus === 'pending');

      if (pendingSales.length === 0) return;

      setIsSyncing(true);
      const toastId = toast.loading(`Menyinkronkan ${pendingSales.length} transaksi...`);
      let successCount = 0;

      const newSales = [...sales]; // Clone to mutate state locally after sync

      for (const sale of pendingSales) {
        try {
          // Sync Map

          const salePayload = {
            order_no: sale.orderNo,
            date: sale.date,
            total_amount: sale.totalAmount,
            payment_method: sale.paymentMethod,
            status: 'Paid',
            waiter_name: sale.waiterName || 'Cashier',
            table_no: sale.tableNo || null,
            customer_name: sale.customerName || 'Guest',
            branch_id: currentBranchId,
            discount: sale.discount || 0,
            subtotal: sale.subtotal || sale.totalAmount,
            tax: sale.tax || 0,
            service_charge: 0 // Not explicitly in SalesOrder
          };

          // [IDEMPOTENCY CHECK] Check if Order No already exists (Idempotency)
          const { data: existingSale } = await supabase
            .from('sales')
            .select('id')
            .eq('order_no', sale.orderNo)
            .maybeSingle();

          let saleData;
          if (existingSale) {
            console.log('[Sync] Order already exists, skipping insert:', sale.orderNo);
            saleData = existingSale;
          } else {
            const { data, error: saleError } = await supabase
              .from('sales')
              .insert([salePayload])
              .select()
              .single();

            if (saleError) throw saleError;
            saleData = data;
          }

          // Items - Snapshot HPP saat transaksi (Metode Snapshot HPP)
          const itemsPayload = (sale.productDetails || []).map((item: any) => {
            const matchedProd = products.find((p: any) => p.id === item.id || p.name === item.name);
            return {
              sale_id: saleData.id,
              product_id: item.id || (matchedProd ? matchedProd.id : null),
              product_name: item.name,
              quantity: item.quantity,
              price: item.price,
              cost: (matchedProd && matchedProd.cost) ? matchedProd.cost : (item.cost || 0),
              variant_id: null,
              note: ''
            };
          });

          const { error: itemsError } = await supabase.from('sale_items').insert(itemsPayload);
          if (itemsError) throw itemsError;

                              if (sale.status === 'Paid') {
            await recordAccountingEntry({ ...sale, id: saleData.id }, itemsPayload);
          }

          const index = newSales.findIndex(s => s.id === sale.id);
          if (index !== -1) {
            newSales[index] = { ...newSales[index], syncStatus: 'synced' };
          }
          successCount++;
        } catch (err: any) {
          console.error("Sync error for sale:", sale.orderNo, err);
          const errMsg = err.message || 'Error Database';
          const isNetworkError = errMsg.toLowerCase().includes('fetch') || 
                                errMsg.toLowerCase().includes('network') ||
                                err.status === 0;
          
          if (isNetworkError) {
            toast.error(`Gagal Sinkron: Cek koneksi internet Anda.`, { id: toastId });
            break; // Stop loop if network is down
          }
          
          toast.error(`Gagal Sinkron ${sale.orderNo}: ${errMsg}`, { duration: 5000 });
          // Keep as pending
        }
      }

      if (successCount > 0) {
        setSales(newSales);
        toast.success(`${successCount} transaksi berhasil disinkronkan!`, { id: toastId });
      } else {
        toast.dismiss(toastId);
      }
      setIsSyncing(false);
    };

    if (isOnline) {
      const timer = setTimeout(() => syncData(), 2000);
      return () => clearTimeout(timer);





    }
  }, [isOnline, sales]);

  // Clock Effect
  const [currentTime, setCurrentTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const recordAccountingEntry = async (sale: any, items: any[], paymentType?: string) => {
    try {
      const orderNo = sale.order_no || sale.orderNo;
      const totalAmount = sale.total_amount || sale.totalAmount;
      const paymentMethod = (sale.payment_method || sale.paymentMethod || '').toLowerCase().trim();
      
      if (!orderNo || !totalAmount) return false;

      // [MODIFIED] Check by reference_id AND source_type instead of fuzzy description
      if (sale.id) {
        const { data: existing } = await supabase
          .from('journal_entries')
          .select('id')
          .eq('reference_id', String(sale.id))
          .eq('source_type', 'sale')
          .maybeSingle();

        if (existing) {
          console.log('Accounting entry already exists for Sale ID:', sale.id);
          return true;
        }
      }

      const isCash =
        paymentType === 'cash' ||
        paymentMethod === 'cash' ||
        paymentMethod === 'tunai' ||
        paymentMethod.includes('tunai') ||
        paymentMethod.includes('cash');

      const debitAcc = isCash ? '101' : '102';

        // 1. Revenue Entry
        const { error: revError } = await supabase.from('journal_entries').insert([{
          date: formatLocalDateForInput(new Date()),
          description: `Penjualan ${orderNo}`,
          debit_account: debitAcc,
          credit_account: '401', // Pendapatan Penjualan
          amount: totalAmount,
          reference_id: String(sale.id),
          source_type: 'sale'
        }]);

        if (revError) {
          console.error('Revenue Sync Failed:', revError);
          // [DIAGNOSTIC] Show explicit error to user if columns are missing
          if (revError.code === '42703') {
            toast.error('Gagal Sinkron: Kolom reference_id belum ada di Database. Harap jalankan SQL script.');
          } else {
            toast.error('Gagal Sinkron Akuntansi: ' + revError.message);
          }
          return false;
        }

        // 2. COGS (HPP) Entry
        const totalCost = items.reduce((acc, item) => acc + ((item.cost || 0) * (item.quantity || 0)), 0);
        if (totalCost > 0) {
          const { error: hppError } = await supabase.from('journal_entries').insert([{
            date: formatLocalDateForInput(new Date()),
            description: `HPP Penjualan ${orderNo}`,
            debit_account: '501', // Pembelian Bahan Baku (HPP)
            credit_account: '104', // Persediaan
            amount: totalCost,
            reference_id: String(sale.id),
            source_type: 'sale'
          }]);
          if (hppError) toast.error('HPP Gagal Sinkron: ' + hppError.message);
        }
      
      // Refresh the local accounting data after successful sync
      fetchAccounting();
      
      return true;
    } catch (err) {
      console.error('Accounting Error:', err);
      return false;
    }
  };

  // --- Printer Helper for Kitchen/Bar Tickets ---
  const handlePayment = async (sale: any, saleData: any, skipTickets = false) => {
    // 1. Filter items for Kitchen vs Bar
    const kitchenItems = (saleData.productDetails || []).filter((item: any) => {
        const target = (item.target || '').toLowerCase().trim();
        const nameLow = (item.name || '').toLowerCase();
        const categoryLow = (item.category || '').toLowerCase();
        const isDrink = ['minum', 'drink', 'beverage', 'juice', 'jus', 'tea', 'teh', 'coffee', 'kopi'].some(k => categoryLow.includes(k) || nameLow.includes(k));
        
        if (target === 'bar') return false; 
        if (target === 'kitchen' || target === 'dapur' || target === 'kds') return true;
        return !isDrink;
    });

    const barItems = (saleData.productDetails || []).filter((item: any) => {
        const target = (item.target || '').toLowerCase().trim();
        const nameLow = (item.name || '').toLowerCase();
        const categoryLow = (item.category || '').toLowerCase();
        const isDrink = ['minum', 'drink', 'beverage', 'juice', 'jus', 'tea', 'teh', 'coffee', 'kopi'].some(k => categoryLow.includes(k) || nameLow.includes(k));
        
        if (target === 'bar') return true;
        if (target === 'kitchen' || target === 'dapur' || target === 'kds') return false;
        return isDrink;
    });

    // 2. Execute printing with delays and awaits
    if (kitchenItems.length > 0 && storeSettings?.auto_print_kitchen && !skipTickets) {
        try {
          console.log('[Printer] Printing to Kitchen...');
          await printerService.printTicket('Kitchen', {
            orderNo: sale.order_no || sale.orderNo,
            tableNo: sale.table_no || '-',
            customerName: sale.customer_name || 'Guest',
            waiterName: sale.waiter_name || '-',
            cashierName: user?.user_metadata?.name || 'Admin',
            time: new Date().toLocaleTimeString(),
            items: kitchenItems.map((item: any) => ({ 
                name: item.name || item.product_name, 
                quantity: item.quantity, 
                note: item.note || item.notes 
            })),
            notes: (saleData as any).note || (saleData as any).notes
          });
        } catch (e) {
          console.error('Kitchen printing failed:', e);
        }
    }

    if (barItems.length > 0 && storeSettings?.auto_print_bar && !skipTickets) {
        try {
          // Delay to avoid Bluetooth collision if kitchen was just printed
          if (kitchenItems.length > 0) await new Promise(r => setTimeout(r, 800));
          
          console.log('[Printer] Printing to Bar...');
          await printerService.printTicket('Bar', {
            orderNo: sale.order_no || sale.orderNo,
            tableNo: sale.table_no || '-',
            customerName: sale.customer_name || 'Guest',
            waiterName: sale.waiter_name || '-',
            cashierName: user?.user_metadata?.name || 'Admin',
            time: new Date().toLocaleTimeString(),
            items: barItems.map((item: any) => ({ 
                name: item.name || item.product_name, 
                quantity: item.quantity, 
                note: item.note || item.notes 
            })),
            notes: (saleData as any).note || (saleData as any).notes
          });
        } catch (e) {
          console.error('Bar printing failed:', e);
        }
    }
  };

  const handleAddSale = async (saleData: Omit<SalesOrder, 'id' | 'orderNo' | 'date' | 'status'> & { id?: number, order_no?: string }): Promise<{ wifiVoucher?: string; wifiNotice?: string } | null> => {
    console.log('[handleAddSale] Starting...', saleData.order_no);
    try {
      let sale;
      let targetId = saleData.id;

      // [SAFETY] If ID is missing, try to find by Order No to prevent duplicates
      if (!targetId && saleData.order_no) {
        const { data: existing } = await supabase
          .from('sales')
          .select('id')
          .eq('order_no', saleData.order_no)
          .maybeSingle();
        if (existing) {
          console.log('Found existing sale by Order No, switching to update mode:', existing.id);
          targetId = existing.id;
        }
      }

      if (targetId) {
        // [UPDATE EXISTING]
        console.log('Updating sale:', targetId);
        const { data, error } = await supabase
          .from('sales')
          .update({
            total_amount: saleData.totalAmount,
            payment_method: saleData.paymentMethod,
            status: 'Paid',
            waiter_name: saleData.waiterName,
            cashier_name: user?.user_metadata?.name || user?.email || role || 'Admin',
            customer_name: saleData.customerName,
            discount: saleData.discount || 0,
            tax: saleData.tax || 0,
            date: new Date().toISOString()
          })
          .eq('id', targetId)
          .select()
          .single();

        if (error) throw error;
        sale = data;
      } else {
        // [CREATE NEW] - Handle Invoice Numbering
        let finalOrderNo = saleData.order_no;

        // Function to generate offline invoice number
        const generateOfflineOrderNo = () => {
          const mode = storeSettings?.offline_invoice_mode || 'auto';
          const prefix = storeSettings?.offline_invoice_prefix || 'OFF';
          const lastNumber = Number(storeSettings?.offline_invoice_last_number) || 0;

          if (mode === 'auto') {
            const nextNumber = lastNumber + 1;
            const newNo = `${prefix}-${nextNumber.toString().padStart(4, '0')}`;
            // Update local counter
            setStoreSettings(prev => prev ? { ...prev, offline_invoice_last_number: nextNumber } : null);
            // Non-blocking update to DB
            supabase.from('store_settings').update({ offline_invoice_last_number: nextNumber }).eq('id', 1).then(() => {});
            return newNo;
          } else {
            const timestamp = Date.now().toString().slice(-6);
            return `${prefix}-${new Date().getFullYear()}-${timestamp}`;
          }
        };

        if (!finalOrderNo) {
          if (isOnline) {
            const mode = storeSettings?.invoice_mode || 'auto';
            const prefix = storeSettings?.invoice_prefix || 'WIN-26';
            const lastNumber = Number(storeSettings?.invoice_last_number) || 0;

            if (mode === 'auto') {
              const nextNumber = lastNumber + 1;
              finalOrderNo = `${prefix}-${nextNumber.toString().padStart(4, '0')}`;
              // Increment the counter
              await supabase.from('store_settings').update({ invoice_last_number: nextNumber }).eq('id', 1);
              setStoreSettings(prev => prev ? { ...prev, invoice_last_number: nextNumber } : null);
            } else {
              const timestamp = Date.now().toString().slice(-6);
              finalOrderNo = `${prefix}-${new Date().getFullYear()}-${timestamp}`;
            }
          } else {
            finalOrderNo = generateOfflineOrderNo();
          }
        }

        const salePayload = {
          order_no: finalOrderNo,
          date: new Date().toISOString(),
          total_amount: saleData.totalAmount,
          payment_method: saleData.paymentMethod,
          status: 'Paid',
          branch_id: currentBranchId,
          waiter_name: saleData.waiterName,
          cashier_name: user?.user_metadata?.name || user?.email || role || 'Admin',
          table_no: saleData.tableNo,
          customer_name: saleData.customerName,
          discount: saleData.discount || 0,
          tax: saleData.tax || 0
        };

        if (isOnline) {
          try {
            const { data, error: saleError } = await supabase.from('sales').insert([salePayload]).select().single();
            if (saleError) throw saleError;
            sale = data;
          } catch (err) {
            console.error('Online save failed, falling back to offline:', err);
            
            // [REGENERATE FOR OFFLINE] If it was generated with online prefix, regenerate with offline prefix
            let offlineOrderNo = finalOrderNo;
            if (!saleData.order_no) { // Only if it was auto-generated
               offlineOrderNo = generateOfflineOrderNo();
               console.log('Regenerated Order No for offline fallback:', offlineOrderNo);
            }

            const tempId = Date.now();
            const offlineSale = { 
              ...salePayload, 
              id: tempId, 
              orderNo: offlineOrderNo, 
              order_no: offlineOrderNo,
              syncStatus: 'pending' as const 
            };
            setSales(prev => [offlineSale as any, ...prev]);
            sale = offlineSale;
            toast.info(`Transaksi disimpan offline (${offlineOrderNo})`);
          }
        } else {
          const tempId = Date.now();
          const offlineSale = { 
            ...salePayload, 
            id: tempId, 
            orderNo: finalOrderNo, 
            order_no: finalOrderNo, 
            syncStatus: 'pending' as const 
          };
          setSales(prev => [offlineSale as any, ...prev]);
          sale = offlineSale;
          toast.info('Transaksi disimpan offline');
        }
      }

      const orderNo = sale.order_no;

      if (!sale) throw new Error('Failed to save sale');

      // 2. Create Sale Items
      const saleItems = (saleData.productDetails || []).map(item => {
        const product = products.find(p => p.name === item.name);
        return {
          sale_id: sale.id,
          product_id: product?.id,
          product_name: item.name,
          quantity: item.quantity,
          price: item.price,
          cost: product?.cost || 0,
          target: item.target || product?.target || 'Waitress',
          category: (item as any).category || product?.category || 'General'
        };
      });

      if (isOnline && sale.syncStatus !== 'pending') {
         const { error: itemsError } = await supabase.from('sale_items').insert(saleItems);
         if (itemsError) console.error('Sale items insert failed:', itemsError);

         // Stock deduction is handled by database trigger (deduct_stock_trigger.sql)
         // This prevents double deduction and ensures offline mobile sales are processed correctly upon sync.

         // [NEW] Post to Accounting immediately for online sales
         if (saleData.totalAmount > 0) {
           await recordAccountingEntry(sale, saleItems, saleData.paymentMethod);
         }
      }

      toast.success(`Transaksi ${orderNo} berhasil disimpan`);
      
      // Update Ref for immediate listener availability
      lastProcessedOrderIdRef.current = sale.id;

      // Table Clearing (Manual stay Occupied)
      if (saleData.tableNo && isOnline) {
        await supabase.from('tables').update({ status: 'Occupied' }).eq('number', saleData.tableNo);
      }

      // --- Automatic Printing ---
      let wifiVoucher = undefined;
      const wifiMinSpend = Number(storeSettings?.wifi_voucher_min_amount) || 0;
      const saleTotal = Number(sale.total_amount) || 0;

      if (storeSettings?.enable_wifi_vouchers && isOnline && saleTotal >= wifiMinSpend) {
        try {
          const { WifiVoucherService } = await import('../lib/WifiVoucherService');
          
          let count = 1;
          const minSpend = Number(storeSettings?.wifi_voucher_min_amount) || 0;
          const multiplier = Number(storeSettings?.wifi_voucher_multiplier) || 0;
          const step = multiplier > 0 ? multiplier : minSpend;
          
          if (step > 0) {
            count = Math.max(1, Math.floor(saleTotal / step));
          }

          if (count > 0) {
            wifiVoucher = await WifiVoucherService.getVoucherForSale(sale.id, currentBranchId, count) || undefined;
          }
        } catch (e) { console.error('WiFi Voucher failed:', e); }
      }

      // 1. Receipt (Cashier)
      await printerService.printReceipt({
        orderNo: orderNo,
        tableNo: saleData.tableNo,
        waiterName: saleData.waiterName || '',
        time: new Date().toLocaleString(),
        items: (saleData.productDetails || []).map(item => ({
          name: item.name,
          quantity: item.quantity,
          price: item.price
        })),
        subtotal: saleData.subtotal || saleData.totalAmount,
        discount: saleData.discount || 0,
        tax: saleData.tax || 0,
        total: saleData.totalAmount,
        paymentType: saleData.paymentMethod || 'Tunai',
        amountPaid: saleData.paidAmount || saleData.totalAmount,
        change: saleData.change || 0,
        customerName: saleData.customerName,
        cashierName: user?.user_metadata?.name || user?.email || role || 'Admin',
        wifiVoucher: wifiVoucher,
        wifiNotice: storeSettings?.wifi_voucher_notice
      });

      // 2. Kitchen & Bar Tickets
      // Pass true for skipTickets because POS (CashierInterface) handles its own printing via executeSmartPrint
      await handlePayment(sale, saleData, true);

      if (isOnline) await fetchTransactions();
      if (isOnline) await recordAccountingEntry(sale, saleItems, saleData.paymentMethod);
      
      console.log('[handleAddSale] Completed successfully. Returning voucher info.');
      return { wifiVoucher, wifiNotice: storeSettings?.wifi_voucher_notice };

    } catch (err: any) {
      console.error('Transaction failed:', err);
      toast.error('Gagal menyimpan transaksi: ' + (err.message || 'Unknown error'));
      return null;
    }
  };
  const handleSendToKDS = (orderData: any) => {
    const kdsOrder: SalesOrder = {
      id: `HOLD-${Date.now()}`,
      orderNo: orderData.orderNo || `HLD-${Date.now().toString().slice(-4)}`,
      date: new Date().toISOString(),
      tableNo: orderData.tableNo || '-',
      waiterName: orderData.waiterName || '-',
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      items: (orderData.productDetails || []).reduce((sum: number, i: any) => sum + (Number(i.quantity) || 0), 0),
      productDetails: (orderData.productDetails || []).map((item: any) => {
        const product = products.find(p => p.name === item.name);
        return {
          ...item,
          target: item.target || product?.target || 'Waitress', // Use incoming target or fallback
          status: 'Pending'
        };
      }),
      totalAmount: orderData.totalAmount || 0,
      paymentMethod: orderData.paymentMethod || 'Cash',
      status: 'Pending'
    };
    setPendingOrders(prev => [kdsOrder, ...prev]);

    // --- Automatic Bluetooth Printing ---
    const kitchenItems = kdsOrder.productDetails.filter(i => {
      const target = (i.target || '').toLowerCase().trim();
      return target === 'kitchen' || target === 'dapur' || target === 'kds' || target === 'waitress' || target === '' || target === 'null';
    });
    const barItems = kdsOrder.productDetails.filter(i => (i.target || '').toLowerCase().trim() === 'bar');

    const runPrinting = async () => {
        if (kitchenItems.length > 0 && storeSettings?.auto_print_kitchen) {
          try {
            await printerService.printTicket('Kitchen', {
                orderNo: kdsOrder.orderNo,
                tableNo: kdsOrder.tableNo,
                waiterName: kdsOrder.waiterName,
                cashierName: user?.user_metadata?.name || user?.email || role || 'Admin',
                customerName: orderData.customerName,
                time: kdsOrder.time,
                items: kitchenItems.map(i => ({
                    name: i.name,
                    quantity: i.quantity,
                    note: i.notes
                })),
                notes: orderData.notes || orderData.note
            });
          } catch (e) {
            console.error('KDS Kitchen Print Error:', e);
          }
        }

        if (barItems.length > 0 && storeSettings?.auto_print_bar) {
          try {
            if (kitchenItems.length > 0) await new Promise(r => setTimeout(r, 800));
            
            await printerService.printTicket('Bar', {
                orderNo: kdsOrder.orderNo,
                tableNo: kdsOrder.tableNo,
                waiterName: kdsOrder.waiterName,
                cashierName: user?.user_metadata?.name || user?.email || role || 'Admin',
                customerName: orderData.customerName,
                time: kdsOrder.time,
                items: barItems.map(i => ({
                    name: i.name,
                    quantity: i.quantity,
                    note: i.notes
                })),
                notes: orderData.notes || orderData.note
            });
          } catch (e) {
            console.error('KDS Bar Print Error:', e);
          }
        }
    };

    runPrinting();
  };

  const handleKDSUpdate = async (orderId: number, status: string, items?: any) => {
    console.log("KDS Update triggered", orderId, status, items);
    if (status === 'ItemUpdate') {
      setPendingOrders(prev => prev.map(order =>
        order.id === orderId
          ? {
            ...order,
            productDetails: ((order as any).productDetails || []).map((i: any) => i.name === items.itemName ? { ...i, status: items.newStatus } : i)
          }
          : order
      ));

      await supabase
        .from('sale_items')
        .update({ status: items.newStatus })
        .eq('sale_id', orderId)
        .eq('product_name', items.itemName);

      toast.success(`Menu "${items.itemName}" ${items.newStatus === 'Ready' ? 'siap!' : 'diproses'}`);
      return;
    } else if (status === 'Served') {
      const stationFilter = items?.filter || 'All';
      const order = pendingOrders.find(o => o.id === orderId);
      
      if (order) {
        setPendingOrders(prev => prev.map(o => {
          if (o.id === orderId) {
            return {
              ...o,
              productDetails: ((o as any).productDetails || []).map((i: any) => 
                (stationFilter === 'All' || i.target === stationFilter)
                  ? { ...i, status: 'Served' } 
                  : i
              )
            };
          }
          return o;
        }));

        if (stationFilter === 'All') {
          await supabase.from('sale_items').update({ status: 'Served' }).eq('sale_id', orderId);
        } else {
          await supabase.from('sale_items').update({ status: 'Served' }).eq('sale_id', orderId).eq('target', stationFilter);
        }

        const updatedItems = ((order as any).productDetails || []).map((i: any) => 
          (stationFilter === 'All' || i.target === stationFilter)
            ? { ...i, status: 'Served' } 
            : i
        );
        const allServed = updatedItems.every((i: any) => i.status === 'Served');

        if (allServed) {
          let waitingTimeUpdate = {};
          if (order.date) {
            const start = new Date(order.date).getTime();
            const diff = Date.now() - start;
            const minutes = Math.floor(diff / 60000);
            waitingTimeUpdate = { waiting_time: `${minutes} mnt` };
          }

          const { error } = await supabase.from('sales').update({ status: 'Completed', ...waitingTimeUpdate }).eq('id', orderId);
          if (error) console.error('Failed to complete sale:', error);
          else {
            toast.success('Pesanan selesai & disajikan');
            setPendingOrders(prev => prev.filter(o => o.id !== orderId));
          }
        } else {
          toast.success(`Pesanan bagian ${stationFilter} siap disajikan!`);
        }
      }
      return;
    }
    setPendingOrders(prev => prev.map(order =>
      order.id === orderId
        ? {
          ...order,
          status: status === 'Served' ? 'Served' : order.status,
          productDetails: status === 'ItemUpdate' ? ((order as any).productDetails || []).map((i: any) => i.name === items.itemName ? { ...i, status: items.newStatus } : i) : (order as any).productDetails
        }
        : order
    ).filter(order => status !== 'Served')); // Remove if served (optional, or keep for history)

    // 2. Update DB if it is a persisted order (id is number usually, or check valid ID)
    if (status === 'Served') {
      const order = pendingOrders.find(o => o.id === orderId);
      let waitingTimeUpdate = {};

      if (order?.date) {
        const start = new Date(order.date).getTime();
        const diff = Date.now() - start;
        const minutes = Math.floor(diff / 60000);
        waitingTimeUpdate = { waiting_time: `${minutes} mnt` };
      }

      const { error } = await supabase.from('sales').update({ status: 'Completed', ...waitingTimeUpdate }).eq('id', orderId);
      if (error) console.log('KDS update ignored for local/invalid order ID or DB error:', error.message);
      else toast.success('Pesanan selesai & disajikan');
    }
  };

  const handleAddReturn = async (returnData: Omit<SalesReturn, 'id' | 'returnNo' | 'date' | 'status'>) => {
    try {
      // 1. Find the original sale ID using orderNo
      // Logic: returnData.orderNo is likely the string 'INV-...'. We need to find the sale ID.
      // Since 'sales' state has both ID and orderNo, we can find it there.
      const originalSale = sales.find(s => s.orderNo === returnData.orderNo);

      if (!originalSale) {
        toast.error('Data transaksi asli tidak ditemukan locally, refresh halaman dan coba lagi.');
        return;
      }

      const { error } = await supabase.from('sales_returns').insert([{
        return_no: `RET-${returnData.orderNo}`,
        sale_id: originalSale.id,
        date: new Date().toISOString(),
        reason: returnData.reason,
        refund_amount: 0, // Should be calculated or passed
        status: 'Processed'
      }]);

      if (error) throw error;

      // Update original sale status if needed? 
      // Ideally we update status to 'Returned' or 'Partial Return'
      await supabase.from('sales').update({ status: 'Returned' }).eq('id', originalSale.id);

      toast.success('Retur berhasil diproses');

    } catch (err) {
      console.error('Return failed:', err);
      toast.error('Gagal memproses retur');
    }
  };

  const handleUpdateSale = async (updatedSale: SalesOrder) => {
    try {
      // 1. Update Sales Table
      const { error } = await supabase.from('sales').update({
        payment_method: updatedSale.paymentMethod,
        branch_id: updatedSale.branchId,
        waiter_name: updatedSale.waiterName,
        status: updatedSale.status,
        total_amount: updatedSale.totalAmount,
        customer_name: updatedSale.customerName,
        table_no: updatedSale.tableNo,
      }).eq('id', updatedSale.id);

      if (error) throw error;

      // 2. Update Sale Items (if provided)
      if (updatedSale.productDetails && updatedSale.productDetails.length > 0) {
        // Delete existing items
        const { error: delError } = await supabase.from('sale_items').delete().eq('sale_id', updatedSale.id);
        if (delError) throw delError;

        // Insert updated items
        const itemsPayload = updatedSale.productDetails.map(it => ({
          sale_id: updatedSale.id,
          product_id: (it as any).product_id || null,
          product_name: it.name,
          price: it.price,
          quantity: it.quantity,
          target: (it as any).target || null,
          category: (it as any).category || null
        }));

        const { error: insError } = await supabase.from('sale_items').insert(itemsPayload);
        if (insError) throw insError;
      }

      // 5. [NEW] Accounting Integration: Auto-Journal Entry
      if (updatedSale.status === 'Paid') {
        // Fetch FULL sale data to ensure we have order_no and total_amount for accounting
        const { data: fullSale } = await supabase.from('sales').select('*').eq('id', updatedSale.id).single();
        const { data: items } = await supabase.from('sale_items').select('*').eq('sale_id', updatedSale.id);
        
        if (fullSale && items) {
          await recordAccountingEntry(fullSale, items);
        }
      }

      // [CHANGED] Table Clearing is now MANUAL only (per user request)
      /*
      // Automatically clear table if sale is completed
      if (updatedSale.status === 'Completed' && updatedSale.tableNo) {
        const { error: tableError } = await supabase
          .from('tables')
          .update({ status: 'Empty' })
          .eq('number', updatedSale.tableNo);

        if (tableError) {
          console.error('Failed to clear table:', tableError);
          toast.warning('Transaksi sukses, tapi gagal mengosongkan meja.');
        } else {
          // Optionally refresh tables if needed, but realtime should handle it in other views
        }
      }
      */

      toast.success('Transaksi berhasil diupdate');

      // [FIX] Auto-redirect to KDS if payment is confirmed (Pending/Paid)
      if (['Paid', 'Pending'].includes(updatedSale.status)) {
        setIsCashierOpen(false);
        setActiveModule('kds');
      }
    } catch (err) {
      console.error('Update failed', err);
      toast.error('Gagal update transaksi');
    }
  };

  const handleDeleteSale = async (saleId: number | string) => {
    try {
      if (typeof saleId === 'string' && saleId.startsWith('HOLD-')) {
        setPendingOrders(prev => prev.filter(o => o.id !== saleId));
        toast.success('Pesanan ditahan telah dihapus');
        return;
      }
      // [FIX] Get sale details first to know which table to clear and for Accounting ID
      const { data: sale } = await supabase.from('sales').select('table_no, order_no').eq('id', saleId).single();

      // [FIX] Manual Cascade Delete: Delete items first to avoid Foreign Key constraints
      const { error: itemsError } = await supabase.from('sale_items').delete().eq('sale_id', saleId);
      if (itemsError) console.warn('Failed to delete associated items (might be empty or already gone):', itemsError);

      // [FIX] Manual Cascade Delete: Delete returns if any
      const { error: returnsError } = await supabase.from('sales_returns').delete().eq('sale_id', saleId);
      if (returnsError) console.warn('Failed to delete associated returns:', returnsError);

      // [NEW] Sync Deletion to Accounting (Precise reference mapping)
      await supabase.from('journal_entries').delete().eq('reference_id', String(saleId)).eq('source_type', 'sale');

      // [OLD-BACKUP] Manual Cascade Delete: Delete associated Journal Entry via description if reference cleanup misses anything
      if (sale?.order_no) {
        await supabase.from('journal_entries').delete().ilike('description', `%${sale.order_no}%`);
      }

      // [FIX] Manual Cascade Delete: Unlink WiFi Vouchers (so they can be sold again)
      const { error: wifiError } = await supabase
        .from('wifi_vouchers')
        .update({ is_used: false, used_at: null, sale_id: null })
        .eq('sale_id', saleId);
      if (wifiError) console.warn('Failed to unlink WiFi vouchers:', wifiError);

      const { error } = await supabase.from('sales').delete().eq('id', saleId);
      if (error) throw error;

      // Update table to Empty if it exists
      if (sale?.table_no) {
        await supabase.from('tables').update({ status: 'Empty' }).eq('number', sale.table_no);
        if (currentBranchId) fetchBranchData(currentBranchId); // [FIX] Force refresh tables immediately
      }

      toast.success('Transaksi berhasil dihapus & Meja dikosongkan');
      fetchTransactions(); // Refresh sales list
    } catch (err: any) {
      console.error('Delete failed', err);
      toast.error('Gagal menghapus transaksi: ' + (err.message || 'Unknown error'));
    }
  };

  const handleDeleteSales = async (saleIds: (number | string)[]) => {
    if (saleIds.length === 0) return;

    try {
      const numericIds = saleIds.filter(id => typeof id === 'number') as number[];
      const holdIds = saleIds.filter(id => typeof id === 'string' && (id as string).startsWith('HOLD-'));

      if (holdIds.length > 0) {
        setPendingOrders(prev => prev.filter(o => !holdIds.includes(String(o.id))));
      }

      if (numericIds.length === 0) {
        if (holdIds.length > 0) toast.success('Pesanan ditahan berhasil dihapus');
        return;
      }

      const toastId = toast.loading(`Menghapus ${numericIds.length} transaksi...`);

      // 1. Get all sale details for table clearing and journal matching
      const { data: salesList } = await supabase
        .from('sales')
        .select('id, table_no, order_no')
        .in('id', numericIds);

      // 2. Cascade Deletes
      await supabase.from('sale_items').delete().in('sale_id', numericIds);
      await supabase.from('sales_returns').delete().in('sale_id', numericIds);
      
      // Journal entries matching by order_no patterns
      if (salesList && salesList.length > 0) {
        for (const s of salesList) {
          if (s.order_no) {
            await supabase.from('journal_entries').delete().ilike('description', `%${s.order_no}%`);
          }
        }
      }

      // WiFi Vouchers unlink
      await supabase.from('wifi_vouchers').update({ is_used: false, used_at: null, sale_id: null }).in('sale_id', saleIds);

      // 3. Delete Sales
      const { error } = await supabase.from('sales').delete().in('id', saleIds);
      if (error) throw error;

      // 4. Batch Clear Tables
      if (salesList) {
        const uniqueTables = Array.from(new Set(salesList.map(s => s.table_no).filter(Boolean)));
        if (uniqueTables.length > 0) {
          await supabase.from('tables').update({ status: 'Empty' }).in('number', uniqueTables);
          if (currentBranchId) fetchBranchData(currentBranchId);
        }
      }

      toast.success(`${saleIds.length} transaksi berhasil dihapus`, { id: toastId });
      fetchTransactions();
    } catch (err: any) {
      console.error('Bulk delete failed', err);
      toast.error('Gagal menghapus beberapa transaksi: ' + (err.message || 'Unknown error'));
    }
  };


  /* OLD ROLE-BASED LOGIC DEPRECATED
  const modules = [
    { id: 'dashboard', label: 'Winny Pangeran Natakusuma', icon: LayoutDashboard, color: 'bg-blue-600' },
    { id: 'users', label: 'Pengguna', icon: ShieldCheck, color: 'bg-indigo-600', roles: ['Administrator'] },
    // ...
  ];
  */

  /* 
    PERMISSION RULES:
    1. Administrator role gets EVERYTHING automatically.
    2. Other roles get only what is in their 'permissions' list.
    3. 'dashboard' is always shown acting as Home.
  */
  /* 
    3. 'dashboard' is always shown acting as Home.
  */
  // const { user, role, permissions } = useAuth(); // Duplicate removed
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const isMobile = useIsMobile();



  // NEW PERMISSION-BASED LOGIC WITH GROUPING
  // 1. Define groups
  const menuGroups = [
    {
      title: 'Utama',
      modules: [
        { id: 'dashboard', label: 'Winny Pangeran Natakusuma', icon: '📊', color: 'text-blue-500', bgColor: 'bg-blue-50' },
        { id: 'pos', label: 'Penjualan', icon: '📱', color: 'text-pink-500', bgColor: 'bg-pink-50' },
        { id: 'kds', label: 'Dapur & Bar', icon: '👨‍🍳', color: 'text-orange-500', bgColor: 'bg-orange-50' },
      ]
    },
    {
      title: 'Inventori & Produk',
      modules: [
        { id: 'products', label: 'Produk Master', icon: '☕', color: 'text-emerald-500', bgColor: 'bg-emerald-50' },
        { id: 'inventory', label: 'Stok Bahan', icon: '📦', color: 'text-blue-600', bgColor: 'bg-blue-50' },
        { id: 'purchases', label: 'Pembelian', icon: '🛒', color: 'text-amber-500', bgColor: 'bg-amber-50' },
        { id: 'contacts', label: 'Kontak/Supplier', icon: '📇', color: 'text-indigo-500', bgColor: 'bg-indigo-50' },
        { id: 'promos', label: 'Promo & Diskon', icon: '🏷️', color: 'text-rose-500', bgColor: 'bg-rose-50' },
      ]
    },
    {
      title: 'HRD & Karyawan',
      modules: [
        { id: 'employees', label: 'Master Karyawan', icon: '👥', color: 'text-rose-500', bgColor: 'bg-rose-50' },
        { id: 'attendance', label: 'Absensi Presensi', icon: '📅', color: 'text-violet-500', bgColor: 'bg-violet-50' },
        { id: 'shifts', label: 'Jadwal Kerja', icon: '🕒', color: 'text-cyan-600', bgColor: 'bg-cyan-50' },
        { id: 'payroll', label: 'Sistem Payroll', icon: '💸', color: 'text-emerald-600', bgColor: 'bg-emerald-50' },
      ]
    },
    {
      title: 'Keuangan',
      modules: [
        { id: 'reports', label: 'Laporan Bisnis', icon: '📈', color: 'text-sky-600', bgColor: 'bg-sky-50' },
        { id: 'accounting', label: 'Buku Akuntansi', icon: '💰', color: 'text-blue-600', bgColor: 'bg-blue-50' },
        { id: 'session_history', label: 'Sesi Kasir', icon: '⌛', color: 'text-slate-500', bgColor: 'bg-slate-50' },
        { id: 'performance_indicators', label: 'Bobot Kinerja', icon: '🎯', color: 'text-purple-600', bgColor: 'bg-purple-50' },
      ]
    },
    {
      title: 'Administrasi',
      modules: [
        { id: 'branches', label: 'Manajemen Cabang', icon: '🏢', color: 'text-orange-600', bgColor: 'bg-orange-50' },
        { id: 'users', label: 'Hak Akses', icon: '🔑', color: 'text-blue-700', bgColor: 'bg-blue-50' },
        { id: 'settings', label: 'Pengaturan', icon: '⚙️', color: 'text-gray-500', bgColor: 'bg-gray-50' },
      ]
    }
  ];

  // Helper to check permission
  const hasPermission = (moduleId: string) => {
    const roleLower = role ? role.toLowerCase() : '';
    
    // Administrator, Manager, Owner full access
    if (roleLower === 'administrator' || roleLower === 'admin' || roleLower === 'manager' || roleLower === 'owner') {
      return true;
    }

    // Explicitly hide products icon if not administrator
    if (moduleId === 'products') return false;

    // Operational roles strict check
    if (roleLower === 'cashier' || roleLower === 'kasir') {
      return ['pos', 'kds', 'session_history', 'attendance'].includes(moduleId);
    }
    
    if (roleLower === 'kitchen' || roleLower === 'dapur') {
      return ['kds', 'attendance'].includes(moduleId);
    }
    
    if (roleLower === 'waiter' || roleLower === 'pelayan') {
      return ['pos', 'kds', 'attendance'].includes(moduleId);
    }

    // Default for any other roles (including explicit permissions if set)
    // Removed the "if (moduleId === 'dashboard') return true;" so dashboard is NO LONGER public.
    if (moduleId === 'dashboard') {
      return ['administrator', 'manager', 'owner', 'supervisor', 'spv'].includes(roleLower);
    }

    return permissions.includes(moduleId);
  };




  // --- Contacts Integration ---
  const fetchContacts = async () => {
    const { data, error } = await supabase.from('contacts').select('*').order('created_at', { ascending: false });
    if (error) {
      console.error('Error fetching contacts:', error);
      toast.error('Gagal memuat kontak');
    } else {
      setContacts(data || []);
    }
  };

  useEffect(() => {
    fetchContacts();

    // Subscribe to realtime changes
    const subscription = supabase
      .channel('contacts_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'contacts' }, () => {
        fetchContacts();
      })
      .subscribe();

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  const handleCreateContact = async (newContact: any) => {
    // Remove id if it's a placeholder (like Date.now()) to let DB generate it, 
    // BUT since the UI might pass 'id' from formData, we should sanitize it.
    // Actually, ContactsView passes everything including Date.now() id if we don't change it there.
    // Let's expect the view to pass data without ID for new creation, OR we strip it here.
    const { id, ...contactData } = newContact;

    const { error } = await supabase.from('contacts').insert([contactData]);
    if (error) {
      console.error('Error creating contact:', error);
      toast.error('Gagal membuat kontak');
    } else {
      toast.success('Kontak berhasil dibuat');
    }
  };

  const handleUpdateContact = async (updatedContact: any) => {
    const { error } = await supabase.from('contacts').update(updatedContact).eq('id', updatedContact.id);
    if (error) {
      console.error('Error updating contact:', error);
      toast.error('Gagal memperbarui kontak');
    } else {
      toast.success('Kontak berhasil diperbarui');
    }
  };

  const handleDeleteContact = async (id: number) => {
    const { error } = await supabase.from('contacts').delete().eq('id', id);
    if (error) {
      console.error('Error deleting contact:', error);
      toast.error('Gagal menghapus kontak');
    } else {
      toast.success('Kontak berhasil dihapus');
    }
  };


  // --- Accounting Handlers ---
  const handleAddAccount = async (account: any) => {
    const { code, name, type, parent_code, description } = account;
    // Sanitize parent_code to be null if empty string
    const sanitizedParentCode = parent_code || null;
    
    const { error } = await supabase.from('accounts').insert([{ 
      code, 
      name, 
      type, 
      parent_code: sanitizedParentCode,
      description,
      order_index: account.order_index || 0
    }]);
    if (error) {
      if (error.code === '23505') {
        toast.error('Gagal: Kode Akun "' + code + '" sudah digunakan oleh akun lain.');
      } else {
        toast.error('Gagal menambah akun: ' + error.message);
      }
    } else {
      const isLabel = type === 'Label';
      toast.success(isLabel ? 'Teks/Label berhasil disimpan' : 'Akun berhasil ditambahkan');
      fetchAccounting();
    }
  };

  const handleUpdateAccount = async (account: any) => {
    const { code, name, type, parent_code, description } = account;
    // Sanitize parent_code to be null if empty string
    const sanitizedParentCode = parent_code || null;

    const { error } = await supabase.from('accounts').update({ 
      name, 
      type, 
      parent_code: sanitizedParentCode,
      description,
      order_index: account.order_index
    }).eq('code', code);
    if (error) {
      toast.error('Gagal update akun: ' + error.message);
    } else {
      const isLabel = type === 'Label';
      toast.success(isLabel ? 'Teks/Label berhasil diperbarui' : 'Akun berhasil diupdate');
      fetchAccounting();
    }
  };

  const handleDeleteAccount = async (code: string) => {
    const { error } = await supabase.from('accounts').delete().eq('code', code);
    if (error) {
      toast.error('Gagal hapus akun: ' + error.message);
    } else {
      toast.success('Akun berhasil dihapus');
      fetchAccounting();
    }
  };

  const handleAddJournalEntry = async (entry: any) => {
    const { date, description, debitAccount, creditAccount, amount } = entry;
    const { error } = await supabase.from('journal_entries').insert([{
      date,
      description,
      debit_account: debitAccount,
      credit_account: creditAccount,
      amount
    }]);
    if (error) {
      toast.error('Gagal menambah jurnal: ' + error.message);
    } else {
      toast.success('Jurnal berhasil ditambahkan');
      fetchAccounting();
    }
  };

  const handleDeleteJournalEntry = async (id: number) => {
    try {
      const { error } = await supabase.from('journal_entries').delete().eq('id', id);
      if (error) throw error;
      toast.success('Jurnal berhasil dihapus');
      fetchAccounting();
    } catch (err: any) {
      toast.error('Gagal menghapus jurnal: ' + err.message);
    }
  };

  const handleResetJournalEntries = async () => {
    if (!window.confirm('Hapus SEMUA jurnal?')) return;
    try {
      const { error } = await supabase.from('journal_entries').delete().neq('id', 0);
      if (error) throw error;
      toast.success('Data akuntansi di-reset');
      fetchAccounting();
    } catch (err: any) {
      toast.error('Gagal reset jurnal: ' + err.message);
    }
  };

  const handleEmployeeCRUD = async (action: 'create' | 'update' | 'delete', data: any) => {
    try {
      if (action === 'create') {
        const { id, joinDate, offDays, system_role, ...rest } = data;
        const payload = { ...rest, join_date: joinDate, off_days: offDays, branch_id: currentBranchId, system_role };
        const { error } = await supabase.from('employees').insert([payload]);
        if (error) throw error;
        toast.success('Karyawan ditambahkan');
      } else if (action === 'update') {
        const { id, joinDate, offDays, system_role, ...rest } = data;
        const payload = { ...rest, join_date: joinDate, off_days: offDays, branch_id: currentBranchId, system_role };
        const { error } = await supabase.from('employees').update(payload).eq('id', id);
        if (error) throw error;
        toast.success('Data karyawan diupdate');
      } else if (action === 'delete') {
        const { error } = await supabase.from('employees').delete().eq('id', data.id);
        if (error) throw error;
        toast.success('Karyawan dihapus');
      }
    } catch (err: any) {
      toast.error('Error Employee: ' + err.message);
    }
  };

  const handleDepartmentCRUD = async (action: 'create' | 'delete', data: any) => {
    try {
      if (action === 'create') {
        const { id, ...rest } = data;
        const { error } = await supabase.from('departments').insert([rest]);
        if (error) throw error;
        toast.success('Departemen ditambahkan');
      } else if (action === 'delete') {
        const { error } = await supabase.from('departments').delete().eq('id', data.id);
        if (error) throw error;
        toast.success('Departemen dihapus');
      }
    } catch (err: any) {
      toast.error('Error Dept: ' + err.message);
    }
  };
  const handleUpdateSettings = async (newSettings: any) => {
    const previousSettings = storeSettings;
    setStoreSettings({ ...storeSettings, ...newSettings });
    try {
      const { error } = await supabase.from('store_settings').upsert({
        id: 1,
        ...newSettings,
        updated_at: new Date()
      });
      if (error) {
        setStoreSettings(previousSettings);
        throw error;
      }
      toast.success('Pengaturan berhasil disimpan');
    } catch (err: any) {
      toast.error('Gagal simpan pengaturan: ' + err.message);
    }
  };

  // --- Branch Handlers ---
  const handleBranchAction = async (action: 'create' | 'update' | 'delete', data: any) => {
    try {
      if (action === 'create') {
        const { error } = await supabase.from('branches').insert([data]);
        if (error) throw error;
        toast.success('Cabang berhasil dibuat');
      } else if (action === 'update') {
        const { id, ...rest } = data;
        const { error } = await supabase.from('branches').update(rest).eq('id', id);
        if (error) throw error;
        toast.success('Cabang berhasil diupdate');
      } else if (action === 'delete') {
        const { error } = await supabase.from('branches').delete().eq('id', data.id);
        if (error) throw error;
        toast.success('Cabang berhasil dihapus');
      }
    } catch (err: any) {
      toast.error('Error Branch: ' + err.message);
    }
  };

  // --- Shift Handlers ---
  const handleShiftCRUD = async (action: 'create' | 'update' | 'delete', data: any) => {
    try {
      if (action === 'create') {
        const { error } = await supabase.from('shifts').insert([data]);
        if (error) throw error;
        toast.success('Master Shift berhasil dibuat');
      } else if (action === 'update') {
        const { id, ...rest } = data;
        const { error } = await supabase.from('shifts').update(rest).eq('id', id);
        if (error) throw error;
        toast.success('Master Shift berhasil diupdate');
      } else if (action === 'delete') {
        const { error } = await supabase.from('shifts').delete().eq('id', data.id);
        if (error) throw error;
        toast.success('Master Shift berhasil dihapus');
      }
    } catch (err: any) {
      toast.error('Error Shift: ' + err.message);
    }
  };

  const handleScheduleCRUD = async (action: 'create' | 'update' | 'delete', data: any) => {
    try {
      if (action === 'create') {
        // Transform camelCase to snake_case for DB
        const dbData = {
          employee_id: data.employeeId,
          employee_name: data.employeeName,
          shift_id: data.shiftId,
          date: data.date
        };
        const { error } = await supabase.from('shift_schedules').insert([dbData]);
        if (error) throw error;
        toast.success('Jadwal berhasil dibuat');
      } else if (action === 'update') {
        const dbData = {
          employee_id: data.employeeId,
          employee_name: data.employeeName,
          shift_id: data.shiftId,
          date: data.date
        };
        const { error } = await supabase.from('shift_schedules').update(dbData).eq('id', data.id);
        if (error) throw error;
        toast.success('Jadwal berhasil diupdate');
      } else if (action === 'delete') {
        const { error } = await supabase.from('shift_schedules').delete().eq('id', data.id);
        if (error) throw error;
        toast.success('Jadwal berhasil dihapus');
      }
    } catch (err: any) {
      toast.error('Error Schedule: ' + err.message);
    }
  };


  // Theme Effect (Sync on load)
  useEffect(() => {
    if (storeSettings?.theme_mode === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [storeSettings?.theme_mode]);

  // Sync Printer Template
  useEffect(() => {
    if (storeSettings) {
      printerService.setTemplate({
        ...storeSettings, // Spread all settings to ensure kitchen/bar keys are included
        header: storeSettings.receipt_header,
        address: storeSettings.address,
        footer: storeSettings.receipt_footer,
        paperWidth: storeSettings.receipt_paper_width,
        showDate: storeSettings.show_date,
        showWaiter: storeSettings.show_waiter,
        showTable: storeSettings.show_table,
        showCustomerName: storeSettings.show_customer_name,
        showLogo: storeSettings.show_logo,
        logoUrl: storeSettings.receipt_logo_url
      });
    }
  }, [storeSettings]);

  const renderActiveModule = () => {
    switch (activeModule) {
      case 'dashboard': return (
        <DashboardView
          contacts={contacts}
          sales={sales}
          returns={returns}
          products={products}
          ingredients={inventoryIngredients}
          currentBranchId={currentBranchId}
          voucherStats={voucherStats}
          storeSettings={storeSettings}
          onNavigate={(module, tab) => {
            setActiveModule(module as ModuleType);
            if (tab) setSalesViewTab(tab);
          }}
        />
      );
      case 'users': return (
        <UsersView branches={branches} />
      );
      case 'contacts': return (
        <ContactsView
          contacts={contacts}
          setContacts={setContacts}
          onAdd={handleCreateContact}
          onUpdate={handleUpdateContact}
          onDelete={handleDeleteContact}
        />
      );
      case 'products': return (
        <ProductsView
          products={products}
          setProducts={setProducts}
          ingredients={inventoryIngredients}
          categories={categories}
          setCategories={setCategories}
          units={units}
          setUnits={setUnits}
          brands={brands}
          setBrands={setBrands}
          onProductCRUD={async (action, data) => {
            try {
              console.log('onProductCRUD triggered:', { action, data });
              if (action === 'create' || action === 'update') {
                const { recipe, addons, id, ...rest } = data;
                const validColumns = ['code', 'name', 'category', 'brand', 'unit', 'price', 'cost', 'stock', 'min_stock', 'image_url', 'is_sellable', 'is_taxed', 'is_stock_ready', 'target', 'branch_id', 'sort_order', 'recipe_date'];
                const productData: any = {};
                validColumns.forEach(col => {
                  if (rest[col] !== undefined) productData[col] = rest[col];
                });

                if (productData.price !== undefined) productData.price = Number(productData.price) || 0;
                if (productData.cost !== undefined) productData.cost = Number(productData.cost) || 0;
                if (productData.stock !== undefined) productData.stock = Number(productData.stock) || 0;
                if (productData.min_stock !== undefined) productData.min_stock = Number(productData.min_stock) || 0;

                let productId = id;
                if (action === 'create') {
                  productData.branch_id = currentBranchId;
                  const { data: newProd, error } = await supabase.from('products').insert([productData]).select().single();
                  if (error) throw error;
                  productId = newProd.id;
                } else {
                  const { error } = await supabase.from('products').update(productData).eq('id', id);
                  if (error) throw error;
                }

                if (recipe && Array.isArray(recipe) && recipe.length > 0) {
                  await supabase.from('product_recipes').delete().eq('product_id', productId);
                  const recipeItems = recipe.map((r: any) => ({
                    product_id: productId,
                    ingredient_id: r.ingredientId,
                    amount: r.amount
                  }));
                  const { error: recipeError } = await supabase.from('product_recipes').insert(recipeItems);
                  if (recipeError) console.error('Error saving recipe:', recipeError);
                }

                if (addons && Array.isArray(addons) && addons.length > 0) {
                  await supabase.from('product_addons').delete().eq('product_id', productId);
                  const addonItems = addons.map((a: any) => ({
                    product_id: productId,
                    name: a.name,
                    price: a.price
                  }));
                  const { error: addonError } = await supabase.from('product_addons').insert(addonItems);
                  if (addonError) console.error('Error saving addons:', addonError);
                }

                toast.success(`Produk berhasil ${action === 'create' ? 'dibuat' : 'diupdate'}`);
              } else if (action === 'delete') {
                await handleMasterDataCRUD('products', action, data);
              }
            } catch (err: any) {
              console.error('Error saving product:', err);
              toast.error(`Gagal menyimpan: ${err.message || 'Error'}`);
            }
          }}
          onCategoryCRUD={(action, data) => handleMasterDataCRUD('categories', action, data)}
          onUnitCRUD={(action, data) => handleMasterDataCRUD('units', action, data)}
          onBrandCRUD={(action, data) => handleMasterDataCRUD('brands', action, data)}
          currentBranchId={currentBranchId}
          permissions={permissions}
        />
      );
      case 'purchases': return (
        <PurchasesView
          purchases={purchases}
          returns={purchaseReturns}
          onCRUD={(table, action, data) => handleMasterDataCRUD(table, action, data)}
          currentBranchId={currentBranchId}
          contacts={contacts}
          products={products}
          ingredients={inventoryIngredients}
          accounts={accounts}
        />
      );
      case 'kds': return <KDSView orders={pendingOrders} onUpdateStatus={handleKDSUpdate} />;
      case 'pos':
        return (
          <SalesView
            sales={sales}
            returns={returns}
            onAddSale={handleAddSale}
            onAddReturn={handleAddReturn}
            onUpdateSale={handleUpdateSale}
            contacts={contacts}
            employees={employees.filter(e => {
              if (activeCashierNames.length === 0) return true;
              return activeCashierNames.includes(e.name);
            })}
            paymentMethods={paymentMethods}
            tables={tables}
            onDeleteSale={handleDeleteSale}
            onDeleteSales={handleDeleteSales}
            onOpenCashier={() => setIsCashierOpen(true)}
            onClearTableStatus={handleClearTableStatus}
            initialTab={salesViewTab}
            initialDateFilter={{ start: todayLocal, end: todayLocal }}
            currentBranchId={currentBranchId}
            onModeChange={(mode) => setSalesViewTab(mode)}
            onExit={() => setActiveModule('dashboard')}
            settings={storeSettings}
            userRole={role}
            products={products}
          />
        );
      case 'reports':
        return (
          <ReportsView
            sales={sales}
            returns={returns}
            purchases={purchases}
            purchaseReturns={purchaseReturns}
            paymentMethods={paymentMethods}
            storeSettings={storeSettings}
            branchId={currentBranchId}
            branches={branches}
          />
        );
      case 'accounting':
        return (
          <AccountingView
            onAddAccount={handleAddAccount}
            onUpdateAccount={handleUpdateAccount}
            onDeleteAccount={handleDeleteAccount}
            onAddTransaction={handleAddJournalEntry}
            onDeleteTransaction={handleDeleteJournalEntry}
            onResetTransactions={handleResetJournalEntries}
            onPurchaseCRUD={async (target, action, data) => { await handleMasterDataCRUD(target, action, data); }}
            onRefresh={fetchAccounting}
            onBack={() => setActiveModule('payroll')}
            currentBranchId={currentBranchId}
            purchases={purchases}
            sales={sales}
            accounts={accounts}
            transactions={journalEntries}
            storeSettings={storeSettings}
          />
        );
      case 'session_history': return <SessionHistoryView branchId={currentBranchId} storeSettings={storeSettings} />;
      case 'employees': return (
        <EmployeesView
          employees={employees}
          setEmployees={setEmployees}
          departments={departments}
          setDepartments={setDepartments}
          onEmployeeCRUD={handleEmployeeCRUD}
          onDepartmentCRUD={handleDepartmentCRUD}
        />
      );
      case 'performance_indicators': return (
        <PerformanceIndicatorMasterView 
          indicators={performanceIndicators}
          evaluations={performanceEvaluations}
          employees={employees}
          user={user}
          onCRUD={async (action, data) => {
            try {
              if (action === 'create') {
                const { error } = await supabase.from('performance_indicators').insert([{
                  ...data,
                  branch_id: currentBranchId ? Number(currentBranchId) : null
                }]);
                if (error) throw error;
                toast.success('Indikator berhasil ditambahkan');
              } else if (action === 'update') {
                const { id, ...rest } = data;
                const { error } = await supabase.from('performance_indicators').update(rest).eq('id', id);
                if (error) throw error;
                toast.success('Indikator berhasil diperbarui');
              } else if (action === 'delete') {
                const { error } = await supabase.from('performance_indicators').delete().eq('id', data.id);
                if (error) throw error;
                toast.success('Indikator berhasil dihapus');
              }
              const { data: fresh } = await supabase.from('performance_indicators').select('*').or(`branch_id.eq.${currentBranchId},branch_id.is.null`).order('created_at', { ascending: true });
              if (fresh) setPerformanceIndicators(fresh);
            } catch (err: any) {
              toast.error('Gagal memproses indikator: ' + err.message);
            }
          }}
          onEvaluationCRUD={async (action, data) => {
            try {
              if (action === 'create') {
                const { details, employeeId, ...rest } = data;
                const { data: evalData, error: evalError } = await supabase.from('performance_evaluations').insert([{
                  ...rest,
                  employee_id: Number(employeeId),
                  branch_id: currentBranchId ? Number(currentBranchId) : null
                }]).select().single();
                if (evalError) throw evalError;

                if (details && details.length > 0) {
                  const detailsPayload = details.map((d: any) => ({
                    ...d,
                    evaluation_id: evalData.id
                  }));
                  const { error: detailsError } = await supabase.from('performance_evaluation_details').insert(detailsPayload);
                  if (detailsError) throw detailsError;
                }
                
                await syncPerformanceToPayroll(data, Number(employeeId));
                toast.success('Perhitungan nilai berhasil disimpan');
              } else if (action === 'update') {
                const { id, details, employeeId, ...rest } = data;
                const { error: evalError } = await supabase.from('performance_evaluations').update({
                  ...rest,
                  employee_id: Number(employeeId)
                }).eq('id', id);
                if (evalError) throw evalError;

                if (details && Array.isArray(details)) {
                  await supabase.from('performance_evaluation_details').delete().eq('evaluation_id', id);
                  const detailsPayload = details.map((d: any) => ({
                    ...d,
                    evaluation_id: id
                  }));
                  const { error: detailsError } = await supabase.from('performance_evaluation_details').insert(detailsPayload);
                  if (detailsError) throw detailsError;
                }

                await syncPerformanceToPayroll(data, Number(employeeId));
                toast.success('Perhitungan nilai berhasil diperbarui');
              } else if (action === 'delete') {
                const { error } = await supabase.from('performance_evaluations').delete().eq('id', data.id);
                if (error) throw error;
                toast.success('Riwayat perhitungan dihapus');
              }
              const { data: fresh } = await supabase.from('performance_evaluations').select('*').eq('branch_id', currentBranchId).order('evaluation_date', { ascending: false });
              if (fresh) setPerformanceEvaluations(fresh);
            } catch (err: any) {
              toast.error('Gagal memproses perhitungan: ' + err.message);
            }
          }}
        />
      );
      case 'attendance':
        const filteredLogs = attendanceLogs.filter(log => 
          employees.length === 0 || 
          employees.some(e => String(e.id) === String(log.employee_id) || e.name === log.employeeName) ||
          true
        );
        return (
          <AttendanceView 
            logs={filteredLogs} 
            setLogs={setAttendanceLogs} 
            employees={employees} 
            onLogAttendance={handleAttendanceLog}
            settings={storeSettings} 
            userRole={role} 
            onRefresh={fetchAttendance}
            dbInfo={{ url: import.meta.env.VITE_SUPABASE_URL || 'Unknown', error: null }} 
            branchId={currentBranchId}
            shifts={shifts}
            schedules={shiftSchedules}
          />
        );
      case 'payroll':
        const filteredPayroll = payrollData.filter(p => 
          employees.some(e => String(e.id) === String(p.employee_id) || e.name === p.employeeName)
        );
        return (
          <PayrollView
            payroll={filteredPayroll}
            setPayroll={setPayrollData}
            employees={employees}
            evaluations={performanceEvaluations}
            onPayrollAction={handlePayrollAction}
            settings={storeSettings}
          />
        );
      case 'branches': return (
        <BranchesView
          branches={branches}
          onBranchAction={handleBranchAction}
        />
      );
      case 'shifts': return (
        <ShiftsView
          shifts={shifts}
          schedules={shiftSchedules}
          employees={employees}
          onShiftAction={handleShiftCRUD}
          onScheduleAction={handleScheduleCRUD}
        />
      );
      case 'promos': return (
        <PromosView 
          currentBranchId={currentBranchId}
          products={products}
        />
      );
      case 'inventory': return (
        <InventoryView
          ingredients={inventoryIngredients}
          movements={inventoryHistory}
          onIngredientAction={handleIngredientCRUD}
          onStockAdjustment={handleStockAdjustment}
          categories={categories}
          units={units}
          currentBranchId={currentBranchId}
        />
      );
      case 'settings': return (
        <SettingsView
          settings={storeSettings}
          onUpdateSettings={handleUpdateSettings}
          tables={tables}
          onTableAction={handleTableCRUD}
          paymentMethods={paymentMethods}
          onPaymentMethodAction={handlePaymentMethodCRUD}
        />
      );
      default: return (
        <DashboardView
          contacts={contacts}
          sales={sales}
          returns={returns}
          products={products}
          ingredients={inventoryIngredients}
          currentBranchId={currentBranchId}
          voucherStats={voucherStats}
          storeSettings={storeSettings}
          onNavigate={(module, tab) => {
            setActiveModule(module as ModuleType);
            if (tab) setSalesViewTab(tab);
          }}
        />
      );
    }
  };


  return (
    <div translate="no" className="flex h-screen bg-gray-50 dark:bg-gray-900 overflow-hidden font-sans relative transition-colors duration-300">
      <div className="absolute top-0 left-0 w-full h-96 bg-gradient-to-b from-blue-50/50 to-transparent dark:from-blue-900/20 pointer-events-none" />
      {/* Mobile Drawer Backdrop */}
      {isMobileMenuOpen && (
        <div
          onClick={() => setIsMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 md:hidden animate-in fade-in duration-200"
        />
      )}

      {/* Mobile Drawer */}
      <aside
        className={`fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-white dark:bg-gray-900 z-50 md:hidden flex flex-col py-6 shadow-2xl transition-transform duration-300 ease-in-out ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
        }`}
      >
        <div className="px-5 pb-4 flex items-center justify-between border-b border-gray-100 dark:border-gray-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white dark:bg-gray-800 flex items-center justify-center shadow-md border border-gray-100 dark:border-gray-700 overflow-hidden">
              {storeSettings?.receipt_logo_url ? (
                <img src={storeSettings.receipt_logo_url} alt="Logo" className="w-full h-full object-contain p-1" />
              ) : (
                <div className="bg-gradient-to-br from-blue-500 to-indigo-600 w-full h-full flex items-center justify-center">
                  <span className="font-black text-[10px] text-white">POS</span>
                </div>
              )}
            </div>
            <div>
              <span className="font-bold text-gray-800 dark:text-gray-100 text-sm">WinPOS</span>
              <p className="text-[10px] text-gray-400 font-medium">Enterprise Management</p>
            </div>
          </div>
          <button
            onClick={() => setIsMobileMenuOpen(false)}
            className="p-2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 rounded-xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            aria-label="Tutup Menu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-4">
          {menuGroups.map((group, groupIdx) => {
            const visibleModules = group.modules.filter(m => hasPermission(m.id));
            if (visibleModules.length === 0) return null;
            return (
              <div key={groupIdx}>
                <div className="px-3 mb-2 flex items-center gap-2">
                  <div className="w-1 h-3 bg-blue-500 rounded-full" />
                  <h3 className="text-[10px] font-black text-gray-400 uppercase tracking-wider">{group.title}</h3>
                </div>
                <div className="space-y-1">
                  {visibleModules.map((module) => {
                    const IconComponent = module.icon as any;
                    const isActive = activeModule === module.id;
                    return (
                      <button
                        key={module.id}
                        onClick={() => {
                          setActiveModule(module.id as ModuleType);
                          setIsMobileMenuOpen(false);
                        }}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200 text-left ${
                          isActive
                            ? 'bg-blue-50 text-blue-700 shadow-sm font-bold ring-1 ring-blue-100'
                            : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800'
                        }`}
                      >
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg shrink-0 ${isActive ? 'bg-blue-600 text-white' : 'bg-gray-100 dark:bg-gray-800'}`}>
                          {typeof module.icon === 'string' ? (
                            <span>{module.icon}</span>
                          ) : (
                            IconComponent && <IconComponent className="w-5 h-5" />
                          )}
                        </div>
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs uppercase font-extrabold truncate">{module.label}</span>
                          <span className="text-[9px] text-gray-400 truncate">{group.title}</span>
                        </div>
                        {isActive && (
                          <div className="ml-auto w-1.5 h-4 rounded-full bg-blue-500 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-gray-100 dark:border-gray-800 bg-gray-50/50 dark:bg-gray-800/50">
          <div className="flex items-center gap-3 p-2 rounded-xl bg-white dark:bg-gray-800 border border-gray-100 dark:border-gray-700">
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-primary to-blue-500 flex items-center justify-center text-white font-bold text-sm shrink-0">
              {(profileName || user?.user_metadata?.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-gray-800 dark:text-gray-200 truncate">
                {profileName || user?.user_metadata?.name || 'User'}
              </p>
              <p className="text-[10px] text-gray-400 truncate uppercase">{role || 'Staff'}</p>
            </div>
            <button
              onClick={() => {
                setIsMobileMenuOpen(false);
                setShowLogoutConfirm(true);
              }}
              className="p-2 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0"
              title="Keluar"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Desktop Sidebar */}
      <aside className={`hidden md:flex ${isSidebarCollapsed ? 'w-20' : 'w-56'} bg-white/70 dark:bg-gray-900/70 backdrop-blur-xl border-r border-white/20 dark:border-gray-800 flex-col py-8 shadow-[4px_0_24px_-4px_rgba(0,0,0,0.05)] z-20 transition-all duration-300 relative`}>

        {/* Toggle Button */}
        <button
          onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
          className="absolute -right-3 top-10 bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-full p-1 shadow-md hover:bg-gray-50 text-gray-500 z-50"
        >
          {isSidebarCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>

        <div className={`mb-10 px-6 relative flex items-center gap-3 ${isSidebarCollapsed ? 'justify-center' : ''}`}>
          <div className="relative w-11 h-11 rounded-2xl bg-white dark:bg-gray-800 flex items-center justify-center shadow-[0_8px_16px_-4px_rgba(0,0,0,0.1)] border border-gray-100 dark:border-gray-700 transform hover:scale-110 transition-all duration-500 overflow-hidden group/logo">
            {storeSettings?.receipt_logo_url ? (
              <img 
                src={storeSettings.receipt_logo_url} 
                alt="Logo" 
                className="w-full h-full object-contain p-1.5 relative z-10"
              />
            ) : (
              <div className="bg-gradient-to-br from-blue-500 to-indigo-600 w-full h-full flex items-center justify-center">
                <span className="font-black text-[10px] text-white tracking-tighter">POS</span>
              </div>
            )}
            {/* 3D Glass Highlight for Logo */}
            <div className="absolute inset-0 bg-gradient-to-tr from-white/10 to-transparent z-20 pointer-events-none" />
          </div>
          {!isSidebarCollapsed && (
            <div className="flex flex-col animate-in fade-in duration-200">
              <span className="font-bold text-gray-800 dark:text-gray-100 text-sm tracking-tight leading-none">ERPPOS</span>
              <span className="text-[10px] text-gray-400 font-medium">Enterprise Management</span>
            </div>
          )}
        </div>
        <nav className="flex-1 overflow-y-auto py-6 px-3 space-y-6 scrollbar-thin scrollbar-thumb-gray-200">
          {menuGroups.map((group, groupIdx) => {
            // Filter modules in this group based on permission
            const visibleModules = group.modules.filter(m => hasPermission(m.id));

            // If no modules are visible in this group, hide the group entirely
            if (visibleModules.length === 0) return null;

            return (
              <div key={groupIdx}>
                {!isSidebarCollapsed && (
                  <div className="px-3 mb-2 flex items-center gap-2">
                    <div className="w-1 h-3 bg-blue-500 rounded-full" />
                    <h3 className="text-[10px] font-black text-gray-400 uppercase tracking-[0.2em] animate-in fade-in slide-in-from-left-2 duration-500">
                      {group.title}
                    </h3>
                  </div>
                )}
                {isSidebarCollapsed && (
                  <div className="w-full h-px bg-gray-200 dark:bg-gray-700 my-2 mx-auto w-1/2" />
                )}
                <div className="space-y-1">
                    {visibleModules.map((module) => {
                      const IconComponent = module.icon as any;
                      const isActive = activeModule === module.id;
                      const colorClass = isActive ? 'text-white' : module.color;
                      const bgClass = isActive ? 'bg-primary' : `${module.bgColor} bg-opacity-30 group-hover:bg-opacity-100`;

                      return (
                        <button
                          key={module.id}
                          onClick={() => {
                            setActiveModule(module.id as ModuleType);
                          }}
                          className={`w-full flex items-center ${isSidebarCollapsed ? 'justify-center px-0' : 'justify-start px-2.5'} gap-2.5 py-1.5 rounded-lg transition-all duration-200 group relative ${isActive
                            ? 'bg-blue-50/80 text-blue-700 shadow-sm ring-1 ring-blue-100/50'
                            : 'text-gray-500 hover:bg-gray-50 hover:text-gray-900'
                            }`}
                          title={isSidebarCollapsed ? module.label : ''}
                        >
                          <div className={`
                            relative flex items-center justify-center w-10 h-10 rounded-2xl transition-all duration-500
                            ${isActive 
                              ? 'bg-gradient-to-br from-blue-500 via-blue-600 to-indigo-700 shadow-[0_8px_20px_-4px_rgba(59,130,246,0.5)] scale-110 -rotate-2 ring-2 ring-white/20' 
                              : `bg-white dark:bg-gray-800 shadow-[0_4px_12px_-2px_rgba(0,0,0,0.08)] border border-gray-100 dark:border-gray-700 group-hover:scale-110 group-hover:shadow-[0_12px_24px_-8px_rgba(0,0,0,0.15)] group-hover:-translate-y-1 group-hover:rotate-1`
                            }
                          `}>
                            {/* 3D Depth Base for Non-Active */}
                            {!isActive && (
                              <div className={`absolute inset-0 rounded-2xl opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-br ${module.bgColor.replace('bg-', 'from-').replace('50', '400')} to-transparent opacity-20`} />
                            )}
                            
                            {/* Inner Glow/Highlight */}
                            <div className={`absolute inset-[1px] rounded-[14px] bg-gradient-to-br from-white/30 to-transparent pointer-events-none z-20`} />
                            
                            {typeof module.icon === 'string' ? (
                              <span className={`text-xl relative z-10 transition-all duration-500 ${isActive ? 'drop-shadow-[0_4px_6px_rgba(0,0,0,0.4)] scale-110' : 'group-hover:scale-125 group-hover:drop-shadow-[0_4px_8px_rgba(0,0,0,0.1)]'}`}>
                                {module.icon}
                              </span>
                            ) : (
                              IconComponent && <IconComponent className={`
                                w-5 h-5 relative z-10 transition-all duration-500
                                ${isActive ? 'text-white drop-shadow-[0_4px_6px_rgba(0,0,0,0.4)] scale-110' : `${module.color} group-hover:scale-125 group-hover:drop-shadow-[0_4px_8px_rgba(0,0,0,0.1)]`}
                              `} />
                            )}
                          
                          {/* Bottom Shadow for 3D feel */}
                          <div className={`absolute -bottom-1 left-1/2 -translate-x-1/2 w-1/2 h-1 bg-black/10 blur-sm rounded-full transition-all duration-500 ${isActive ? 'opacity-40 scale-125' : 'opacity-0 group-hover:opacity-20 group-hover:scale-110'}`} />
                        </div>

                        {!isSidebarCollapsed && (
                          <div className="flex flex-col gap-0.5 overflow-hidden">
                            <span className={`font-black text-[11px] uppercase tracking-tighter transition-colors duration-200 ${isActive ? 'text-blue-700' : 'text-gray-500 group-hover:text-gray-900'}`}>
                              {module.label}
                            </span>
                            <span className={`text-[8px] font-medium opacity-60 truncate ${isActive ? 'text-blue-600' : 'text-gray-400'}`}>
                              {group.title}
                            </span>
                          </div>
                        )}
                        
                        {!isSidebarCollapsed && isActive && (
                          <div className="ml-auto w-1 h-6 rounded-full bg-blue-500 shadow-[0_0_12px_rgba(59,130,246,0.6)] animate-in slide-in-from-right duration-500" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* PROFILE FOOTER */}
        <div className="px-3 mt-auto">
          <div className={`flex items-center gap-3 p-2 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-100 dark:border-gray-700 ${isSidebarCollapsed ? 'justify-center' : ''}`}>
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-primary to-blue-500 flex items-center justify-center text-white font-bold flex-shrink-0 shadow-sm uppercase">
               {(profileName || user?.user_metadata?.name || 'U').charAt(0)}
            </div>
            {!isSidebarCollapsed && (
              <div className="flex-1 min-w-0 overflow-hidden">
                <p className="text-xs font-bold text-gray-700 dark:text-gray-200 truncate">
                  {profileName || user?.user_metadata?.name || 'User'}
                </p>
                <p className="text-[10px] text-gray-400 font-medium truncate uppercase">
                  {role || 'Staff'}
                </p>
                {profileEmail && (
                  <p className="text-[9px] text-gray-400 truncate lowercase mt-0.5 italic">
                    {profileEmail}
                  </p>
                )}
              </div>
            )}
            {!isSidebarCollapsed && (
              <button
                onClick={() => setShowLogoutConfirm(true)}
                className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors"
                title="Keluar"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
          {isSidebarCollapsed && (
            <button
              onClick={() => setShowLogoutConfirm(true)}
              className="mt-2 w-full flex items-center justify-center p-2 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>

      </aside>

      <main className="flex-1 h-screen flex flex-col overflow-hidden bg-gray-50/50 dark:bg-gray-900/50 relative">
        {/* Header - Fixed Height, Flex None */}
        <header className="h-16 md:h-20 flex-none bg-white/90 dark:bg-gray-900/90 backdrop-blur-md border-b border-gray-200/50 dark:border-gray-800 px-3 md:px-6 flex items-center justify-between shadow-sm z-30">
          <div className="flex items-center gap-2 md:gap-3 min-w-0">
            {/* Mobile Hamburger Button */}
            <button
              onClick={() => setIsMobileMenuOpen(true)}
              className="md:hidden p-2 -ml-1 text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-xl transition-colors shrink-0"
              aria-label="Buka Menu"
            >
              <Menu className="w-6 h-6" />
            </button>

            <div className="min-w-0">
              <h1 className="text-base md:text-2xl font-bold text-gray-800 dark:text-white tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-gray-900 to-gray-600 dark:from-white dark:to-gray-400 flex items-center gap-1.5 md:gap-2 truncate">
                <span className="truncate">{menuGroups.flatMap(g => g.modules).find(m => m.id === activeModule)?.label || 'WinPOS'}</span>
                <span className="text-[9px] md:text-[10px] bg-red-500 text-white px-1.5 py-0.5 rounded-full shrink-0 font-bold">V2.2</span>
              </h1>
              <p className="text-[9px] md:text-[10px] text-gray-500 font-medium tracking-wide uppercase opacity-80 hidden sm:block">Sistem Terintegrasi</p>
            </div>
          </div>

          <div className="flex items-center gap-2 md:gap-4 shrink-0">
            {/* Branch Selector */}
            <div className="flex items-center gap-1.5 bg-gray-50 dark:bg-gray-800 px-2 md:px-3 py-1.5 rounded-xl border border-gray-200 dark:border-gray-700 max-w-[130px] sm:max-w-none">
              <Store className="w-3.5 h-3.5 text-primary shrink-0" />
              <select
                value={currentBranchId}
                onChange={(e) => setCurrentBranchId(e.target.value)}
                className="bg-transparent text-[11px] md:text-xs font-bold text-gray-700 dark:text-gray-200 outline-none cursor-pointer truncate"
              >
                {branches.map(branch => (
                  <option key={branch.id} value={branch.id}>{branch.name}</option>
                ))}
              </select>
            </div>

            <div className="h-6 w-[1px] bg-gray-200 hidden lg:block" />

            {/* Sync Status */}
            <div className="hidden sm:flex items-center gap-3 bg-gray-50 px-3 py-1.5 rounded-xl border border-gray-200">
              <button
                className="flex flex-col items-center hover:bg-gray-100 dark:hover:bg-gray-700/50 rounded-lg p-1 transition-colors cursor-pointer"
                title={isOnline ? "Klik untuk Paksa Offline" : "Klik untuk Coba Online"}
                onClick={() => {
                  const currentForce = localStorage.getItem('force_offline') === 'true';
                  const targetForce = isOnline ? 'true' : 'false';
                  localStorage.setItem('force_offline', targetForce);
                  window.dispatchEvent(new Event('force-offline-change'));
                  if (targetForce === 'true') {
                    toast.warning('Mode Offline Diaktifkan Manual');
                  } else {
                    toast.info('Mode Online Diaktifkan (Mencoba hubungkan...)');
                  }
                }}
              >
                {isOnline ? (
                  <div className="flex items-center gap-1.5 text-green-600 font-bold text-[10px] uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse" />
                    Online
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-red-500 font-bold text-[10px] uppercase">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    Offline
                  </div>
                )}
              </button>
              <div className="w-[1px] h-4 bg-gray-200" />
              <PWAInstallButton />
              <div className="w-[1px] h-4 bg-gray-200" />
              <button 
                onClick={() => {
                  if (!isOnline) {
                    toast.warning('Anda sedang offline. Hubungkan ke internet untuk sinkronisasi.');
                    return;
                  }
                  syncData();
                }}
                disabled={isSyncing}
                className={`flex items-center gap-1.5 p-1 rounded-lg transition-all ${!isOnline ? 'opacity-50 grayscale' : 'hover:bg-gray-100'}`}
              >
                {sales.some(s => s.syncStatus === 'pending') ? (
                  <div className="flex items-center gap-1.5 text-orange-500 text-[10px] font-semibold">
                    <RotateCcw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                    <span>{sales.filter(s => s.syncStatus === 'pending').length} Pending</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-blue-600 text-[10px] font-semibold">
                    <CheckCircle className="w-3 h-3" />
                    <span>Sync</span>
                  </div>
                )}
              </button>
            </div>

            <div className="h-6 w-[1px] bg-gray-200 hidden lg:block" />

            <button
              onClick={() => setIsCashierOpen(true)}
              className="flex items-center gap-2 p-1 rounded-2xl hover:bg-gray-100 dark:hover:bg-gray-800 transition-all group shrink-0"
              title="Buka Kasir"
            >
              <div className="relative w-9 h-9 md:w-11 md:h-11 rounded-xl md:rounded-2xl bg-gradient-to-br from-rose-400 via-pink-500 to-rose-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-all">
                <span className="text-base md:text-xl relative z-10">🛒</span>
                {pendingCount > 0 && (
                  <div className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] md:min-w-[22px] md:h-[22px] bg-red-600 rounded-full flex items-center justify-center text-[9px] md:text-[10px] font-black border-2 border-white shadow-md text-white px-1">
                    {pendingCount}
                  </div>
                )}
              </div>
            </button>
          </div>
        </header >

        {/* Main Content Area - Scrollable */}
        <div className="flex-1 overflow-auto relative w-full pb-16 md:pb-0">
          <div className="h-full w-full">
            {renderActiveModule()}
          </div>

          {/* Watermark inside scroll area if needed, or outside */}
          <div className="fixed inset-0 flex items-center justify-center opacity-[0.02] pointer-events-none select-none z-0">
            <h1 className="text-[20vw] font-bold text-gray-900 rotate-[-15deg]">WinPOS</h1>
          </div>
        </div>

        {/* Mobile Bottom Navigation Bar */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 dark:bg-gray-900/95 backdrop-blur-lg border-t border-gray-200/80 dark:border-gray-800 px-2 py-1.5 flex items-center justify-around shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
          <button
            onClick={() => setActiveModule('dashboard')}
            className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl transition-all ${
              activeModule === 'dashboard' ? 'text-blue-600 font-bold' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <LayoutDashboard className="w-5 h-5" />
            <span className="text-[10px]">Dashboard</span>
          </button>

          <button
            onClick={() => setIsCashierOpen(true)}
            className="flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl text-rose-500 font-bold relative"
          >
            <div className="w-9 h-9 rounded-full bg-gradient-to-br from-rose-400 to-rose-600 text-white flex items-center justify-center shadow-md -mt-4 ring-4 ring-white dark:ring-gray-900">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <span className="text-[10px]">Kasir</span>
            {pendingCount > 0 && (
              <span className="absolute top-0 right-2 w-4 h-4 rounded-full bg-red-600 text-white text-[9px] font-bold flex items-center justify-center">
                {pendingCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveModule('kds')}
            className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl transition-all ${
              activeModule === 'kds' ? 'text-orange-500 font-bold' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <ChefHat className="w-5 h-5" />
            <span className="text-[10px]">Dapur</span>
          </button>

          <button
            onClick={() => setActiveModule('pos')}
            className={`flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl transition-all ${
              activeModule === 'pos' ? 'text-blue-600 font-bold' : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            <ClockHistory className="w-5 h-5" />
            <span className="text-[10px]">Riwayat</span>
          </button>

          <button
            onClick={() => setIsMobileMenuOpen(true)}
            className="flex flex-col items-center gap-0.5 py-1 px-2 rounded-xl text-gray-400 hover:text-gray-600"
          >
            <Menu className="w-5 h-5" />
            <span className="text-[10px]">Menu</span>
          </button>
        </nav>
      </main >

      {isCashierOpen && (
        <div className="fixed inset-0 z-[100] bg-white animate-in fade-in duration-200">
          <CashierInterface
            orderItems={orderItems}
            orderDiscount={orderDiscount}
            setOrderItems={setOrderItems}
            setOrderDiscount={setOrderDiscount}
            onAddSale={handleAddSale}
            onBack={() => { setIsCashierOpen(false); setAutoSelectedTable(''); }} // Clear selection on close
            contacts={contacts}
            employees={employees.filter(e => {
              if (activeCashierNames.length === 0) return true;
              return activeCashierNames.includes(e.name);
            })}
            onSendToKDS={handleSendToKDS}
            products={products}
            ingredients={inventoryIngredients}
            topSellingProducts={topSellingProducts}
            categories={categories}
            tables={tables}
            activeSales={sales}
            paymentMethods={paymentMethods}
            onDeleteSale={handleDeleteSale}
            onClearTableStatus={handleClearTableStatus}
            settings={storeSettings}
            initialTable={autoSelectedTable} // Pass the auto-selected table
            autoOpenPayment={autoOpenPayment}
            autoOpenSaleId={autoOpenSaleId}
            onAutoPaymentProcessed={() => { setAutoOpenPayment(false); setAutoOpenSaleId(null); }}
            onPaymentSuccess={() => {
              setIsCashierOpen(false);
              setAutoSelectedTable(''); // Clear the selected table to prevent re-opening on same order
              setAutoOpenPayment(false); // Clear auto-open
              setAutoOpenSaleId(null); // Clear auto-open ID
              setOrderItems([]); // Clear cart
              setOrderDiscount(0); // Clear discount
              setActiveModule('kds');
              toast.success('Pembayaran Selesai. Dialihkan ke Dapur.');
            }}
          />
        </div>
      )
      }

      {
        showLogoutConfirm && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-8 animate-in zoom-in-95 duration-200">
              <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-6">
                <LogOut className="w-8 h-8 text-red-600" />
              </div>
              <h3 className="text-xl font-bold text-center text-gray-800 mb-2">Konfirmasi Keluar</h3>
              <p className="text-gray-500 text-center mb-8">Apakah Anda yakin ingin keluar dari sistem? Pastikan semua transaksi sudah tersimpan.</p>
              <div className="flex gap-3">
                <Button
                  variant="outline"
                  className="flex-1 h-12 rounded-xl"
                  onClick={() => setShowLogoutConfirm(false)}
                >
                  Batal
                </Button>
                <Button
                  className="flex-1 h-12 bg-red-600 hover:bg-red-700 text-white rounded-xl shadow-lg shadow-red-100"
                  onClick={async () => {
                    // Check if session guard prevents logout
                    if (!canLogout()) {
                      setShowLogoutConfirm(false);
                      toast.error('Tidak dapat logout!', {
                        description: 'Anda harus menutup shift kasir terlebih dahulu sebelum logout.',
                        duration: 5000
                      });
                      return;
                    }
                    try {
                      await supabase.auth.signOut();
                    } finally {
                      localStorage.removeItem('winpos-auth-token');
                      window.location.href = '/login';
                    }
                  }}
                >
                  Keluar
                </Button>
              </div>
            </div>
          </div>
        )
      }
      
      {/* Floating Quick Attendance Button */}
      {activeModule !== 'attendance' && !isCashierOpen && storeSettings?.show_attendance_fab !== false && (
        <button
          onClick={() => setActiveModule('attendance')}
          className="fixed bottom-20 right-4 md:bottom-8 md:right-8 z-[60] flex items-center gap-2 md:gap-3 bg-gradient-to-r from-blue-600 to-indigo-600 text-white px-3.5 py-3 md:px-6 md:py-4 rounded-full shadow-2xl shadow-blue-500/40 hover:scale-110 hover:-translate-y-1 active:scale-95 transition-all group animate-in slide-in-from-bottom-10 duration-500"
        >
          <div className="relative">
            <Fingerprint className="w-5 h-5 md:w-6 md:h-6" />
            <div className="absolute inset-0 bg-white/20 rounded-full animate-ping"></div>
          </div>
          <span className="font-black text-xs md:text-sm uppercase tracking-wider md:tracking-widest hidden sm:inline">Absensi</span>
          
          {/* Tooltip-like decorative pulse */}
          <div className="absolute -top-1 -right-1 w-2.5 h-2.5 md:w-3 md:h-3 bg-red-500 rounded-full border-2 border-white animate-bounce"></div>
        </button>
      )}
    </div >
  );
}

export default Home;
