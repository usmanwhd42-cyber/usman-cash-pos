import React, { useState } from 'react';
import {
  Package,
  Plus,
  Search,
  X,
  Edit3,
  Download,
  Upload,
  AlertCircle,
  Barcode,
  RefreshCw,
} from 'lucide-react';
import type { ClothingProduct, StoreSettings, UserRole } from '../../types/index.ts';
import { getProductCode, isProductCodeUnique, normalizeCodeInput } from '../cashPosLogic.ts';
import { convertToCSV, downloadFile } from '../../utils/exportUtils.ts';

interface CashInventoryViewProps {
  products: ClothingProduct[];
  settings: StoreSettings;
  userRole: UserRole;
  onSaveProduct: (product: ClothingProduct, isEdit: boolean) => void;
  onBulkImportProducts: (products: ClothingProduct[]) => void;
}

export const CashInventoryView: React.FC<CashInventoryViewProps> = ({
  products,
  settings,
  userRole,
  onSaveProduct,
  onBulkImportProducts,
}) => {
  const curr = settings.currencySymbol;
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
  const [codeNumber, setCodeNumber] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Men Suits');
  const [size, setSize] = useState('M');
  const [color, setColor] = useState('');
  const [price, setPrice] = useState<number>(5000);
  const [costPrice, setCostPrice] = useState<number>(3000);
  const [stock, setStock] = useState<number>(20);

  const categories = [
    'all',
    'Men Suits',
    'Traditional',
    'Bridal Couture',
    'Women Pret',
    'Fabrics',
    'Kids Wear',
    'Accessories',
  ];

  const filtered = products.filter((p) => {
    const matchesCat = categoryFilter === 'all' || p.category === categoryFilter;
    const q = search.toLowerCase();
    const matchesQuery =
      getProductCode(p).toLowerCase().includes(q) ||
      p.name.toLowerCase().includes(q) ||
      p.size.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const openAddModal = () => {
    setEditingId(null);
    setFormError(null);
    const nextSuggestedCode = String(101 + products.length);
    setCodeNumber(nextSuggestedCode);
    setName('');
    setCategory('Men Suits');
    setSize('M');
    setColor('');
    setPrice(5000);
    setCostPrice(3000);
    setStock(20);
    setModalOpen(true);
  };

  const openEditModal = (prod: ClothingProduct) => {
    setEditingId(prod.id);
    setFormError(null);
    setCodeNumber(getProductCode(prod));
    setName(prod.name);
    setCategory(prod.category);
    setSize(prod.size);
    setColor(prod.color);
    setPrice(prod.price);
    setCostPrice(prod.costPrice);
    setStock(prod.stock);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = normalizeCodeInput(codeNumber);
    if (!cleanCode) {
      setFormError('Product Code Number is required.');
      return;
    }
    if (!name.trim()) {
      setFormError('Product Description is required.');
      return;
    }
    if (!isProductCodeUnique(products, cleanCode, editingId || undefined)) {
      setFormError(`Code Number "${cleanCode}" is already assigned to another product.`);
      return;
    }

    const existing = editingId ? products.find((p) => p.id === editingId) : undefined;
    const saved: ClothingProduct = {
      id: editingId || `p-${Date.now()}`,
      codeNumber: cleanCode,
      sku: existing?.sku || `CODE-${cleanCode}`,
      name: name.trim(),
      category,
      size: size.trim() || 'Standard',
      color: color.trim() || 'Standard',
      price: Math.max(0, price),
      costPrice: Math.max(0, costPrice),
      stock: Math.max(0, Math.floor(stock)),
    };

    onSaveProduct(saved, Boolean(editingId));
    setModalOpen(false);
  };

  const handleQuickRestock = (prod: ClothingProduct, delta: number) => {
    onSaveProduct({ ...prod, stock: Math.max(0, prod.stock + delta) }, true);
  };

  const handleExportCSV = () => {
    const headers = ['Code Number', 'Product Description', 'Category', 'Size', 'Color', 'Sale Price', 'Stock'];
    const rows = products.map((p) => [
      getProductCode(p),
      p.name,
      p.category,
      p.size,
      p.color,
      p.price,
      p.stock,
    ]);
    const csv = convertToCSV(headers, rows);
    downloadFile(csv, `usman-cloth-inventory-${new Date().toISOString().split('T')[0]}.csv`, 'text/csv');
  };

  const handleImportCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = String(ev.target?.result || '');
        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        const imported: ClothingProduct[] = [];
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
          if (cols.length < 3 || !cols[0] || !cols[1]) continue;
          const code = normalizeCodeInput(cols[0]);
          imported.push({
            id: `p-imp-${Date.now()}-${i}`,
            codeNumber: code,
            sku: `CODE-${code}`,
            name: cols[1],
            category: cols[2] || 'Fabrics',
            size: cols[3] || 'Standard',
            color: cols[4] || 'Standard',
            price: Math.max(0, parseFloat(cols[5]) || 0),
            costPrice: 0,
            stock: Math.max(0, parseInt(cols[6], 10) || 0),
          });
        }
        if (imported.length > 0) {
          onBulkImportProducts(imported);
          alert(`Imported ${imported.length} products by Code Number.`);
        }
      } catch {
        alert('Invalid CSV format. Expected: Code Number, Description, Category, Size, Color, Sale Price, Stock');
      }
    };
    reader.readAsText(file);
  };

  const brandHex = settings.brandPrimaryHex || '#059669';

  return (
    <div className="space-y-5">
      {/* Top Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center space-x-2 text-emerald-700 font-bold text-xs uppercase tracking-wider mb-1">
              <Barcode className="w-4 h-4" />
              <span>Code-Indexed Inventory Catalog</span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              Product Codes, Descriptions, Sale Prices &amp; Live Stock
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each product has a unique Code Number. Sold invoice quantities automatically deduct &amp; sync here.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 flex items-center space-x-1.5 transition min-h-[42px]"
            >
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>

            <label className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 flex items-center space-x-1.5 cursor-pointer transition min-h-[42px]">
              <Upload className="w-4 h-4" />
              <span>Import CSV</span>
              <input type="file" accept=".csv" onChange={handleImportCSV} className="hidden" />
            </label>

            <button
              type="button"
              onClick={openAddModal}
              style={{ backgroundColor: brandHex }}
              className="px-4 py-2.5 rounded-xl hover:opacity-95 text-white font-black text-xs flex items-center space-x-1.5 shadow-md shadow-emerald-600/20 transition min-h-[44px]"
            >
              <Plus className="w-4 h-4" />
              <span>Add Code Product</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mt-5 pt-4 border-t border-slate-100">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-emerald-600 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Product Code #, description, or size..."
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-300 text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div className="flex items-center space-x-1.5 overflow-x-auto scrollbar-none pb-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                style={categoryFilter === cat ? { backgroundColor: brandHex } : undefined}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap capitalize transition min-h-[38px] ${
                  categoryFilter === cat
                    ? 'text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-emerald-50 hover:text-emerald-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-3xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-slate-200">
              <tr>
                <th className="py-3.5 px-4">Product Code #</th>
                <th className="py-3.5 px-4">Product Description</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Size &amp; Color</th>
                <th className="py-3.5 px-4 text-right">Sale Price</th>
                {userRole === 'admin' && <th className="py-3.5 px-4 text-right">Cost</th>}
                <th className="py-3.5 px-4 text-center">Available Stock</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((prod) => (
                <tr key={prod.id} className="hover:bg-emerald-50/30">
                  <td className="py-3.5 px-4">
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-mono font-black">
                      #{getProductCode(prod)}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {prod.name}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[10px] font-semibold">
                      {prod.category}
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-slate-600">
                    {prod.size} • {prod.color}
                  </td>
                  <td className="py-3.5 px-4 text-right font-black text-emerald-700 text-sm">
                    {curr}{prod.price.toLocaleString()}
                  </td>
                  {userRole === 'admin' && (
                    <td className="py-3.5 px-4 text-right text-slate-500">
                      {curr}{prod.costPrice.toLocaleString()}
                    </td>
                  )}
                  <td className="py-3.5 px-4 text-center">
                    <span
                      className={`px-2.5 py-1 rounded-full font-bold text-[11px] ${
                        prod.stock <= 5
                          ? 'bg-rose-50 text-rose-700 border border-rose-200'
                          : prod.stock <= 15
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      }`}
                    >
                      {prod.stock} units
                    </span>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end space-x-2">
                      <button
                        type="button"
                        onClick={() => handleQuickRestock(prod, 5)}
                        className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-[11px] min-h-[36px]"
                        title="Add +5 stock units"
                      >
                        +5 Stock
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(prod)}
                        className="p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 min-h-[36px]"
                        title="Edit Code / Price / Description"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-base text-slate-900">
                {editingId ? 'Edit Inventory Product' : 'Add New Product with Code Number'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-xs">
              {formError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 flex items-center space-x-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Unique Code Number *
                  </label>
                  <input
                    type="text"
                    required
                    value={codeNumber}
                    onChange={(e) => setCodeNumber(e.target.value)}
                    placeholder="e.g. 113"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  >
                    {categories.filter((c) => c !== 'all').map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Actual Product Description *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Wash & Wear Shalwar Kameez Suit"
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Size
                  </label>
                  <input
                    type="text"
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Color
                  </label>
                  <input
                    type="text"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="e.g. Black"
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Sale Price ({curr}) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={price}
                    onChange={(e) => setPrice(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Cost ({curr})
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={costPrice}
                    onChange={(e) => setCostPrice(parseFloat(e.target.value) || 0)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Stock Qty *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={stock}
                    onChange={(e) => setStock(parseInt(e.target.value, 10) || 0)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-bold"
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-3 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 font-bold min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: brandHex }}
                  className="px-5 py-3 rounded-xl hover:opacity-95 text-white font-black shadow-md shadow-emerald-600/20 min-h-[44px]"
                >
                  {editingId ? 'Update Product' : 'Save to Inventory'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
