import { useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useAuthStore } from "./modules/auth/store/authStore";
import { EmpresaProvider } from "./context/EmpresaProvider";
import PlanGate from "./modules/plan/components/PlanGate";
import { rutaInicio } from "./utils/rutaInicio";

import Login from "./modules/auth/pages/Login";
import ForgotPassword from "./modules/auth/pages/ForgotPassword";
import ResetPassword from "./modules/auth/pages/ResetPassword";
import ChangePasswordPage from "./modules/auth/pages/ChangePasswordPage";
import AcceptTermsPage from "./modules/auth/pages/AcceptTermsPage";
import Dashboard from "./modules/dashboard/pages/Dashboard";
import CreditsPage from "./modules/credits/pages/CreditsPage";
import CreditNewPage from "./modules/credits/pages/CreditNewPage";
import CreditClientPage from "./modules/credits/pages/CreditClientPage";
import CajaLayout from "./modules/caja/components/CajaLayout";
import VenderPage from "./modules/caja/pages/VenderPage";
import CobrarPage from "./modules/caja/pages/CobrarPage";
import VentaPage from "./modules/caja/pages/VentaPage";
import VentasPage from "./modules/caja/pages/VentasPage";
import TurnoPage from "./modules/caja/pages/TurnoPage";
import TurnoDetallePage from "./modules/caja/pages/TurnoDetallePage";
import PreciosPage from "./modules/caja/pages/PreciosPage";
import PuntoVentaSettingsPage from "./modules/settings/pages/PuntoVentaSettingsPage";
import PurchasesPage from "./modules/purchases/pages/PurchasesPage";
import PurchaseCufePage from "./modules/purchases/pages/PurchaseCufePage";
import PurchaseFormPage from "./modules/purchases/pages/PurchaseFormPage";
import PurchaseDetailPage from "./modules/purchases/pages/PurchaseDetailPage";
import InventoryPage from "./modules/inventory/pages/InventoryPage";
import InventoryImportPage from "./modules/inventory/pages/InventoryImportPage";
import InventorySettingsPage from "./modules/inventory/pages/InventorySettingsPage";
import InventoryProductPage from "./modules/inventory/pages/InventoryProductPage";
import InventoryAdjustPage from "./modules/inventory/pages/InventoryAdjustPage";
import QuotesListPage from "./modules/quotes/pages/QuotesListPage";
import QuoteFormPage from "./modules/quotes/pages/QuoteFormPage";
import QuoteDetailPage from "./modules/quotes/pages/QuoteDetailPage";
import InvoicesListPage from "./modules/invoices/pages/InvoicesListPage";
import InvoiceFormPage from "./modules/invoices/pages/InvoiceFormPage";
import InvoiceDetailPage from "./modules/invoices/pages/InvoiceDetailPage";
import InvoiceRepresentationPage from "./modules/invoices/pages/InvoiceRepresentationPage";
import CreditNotesListPage from "./modules/creditNotes/pages/CreditNotesListPage";
import CreditNoteFormPage from "./modules/creditNotes/pages/CreditNoteFormPage";
import CreditNoteDetailPage from "./modules/creditNotes/pages/CreditNoteDetailPage";
import CreditNoteRepresentationPage from "./modules/creditNotes/pages/CreditNoteRepresentationPage";
import DebitNotesListPage from "./modules/debitNotes/pages/DebitNotesListPage";
import DebitNoteFormPage from "./modules/debitNotes/pages/DebitNoteFormPage";
import DebitNoteDetailPage from "./modules/debitNotes/pages/DebitNoteDetailPage";
import DebitNoteRepresentationPage from "./modules/debitNotes/pages/DebitNoteRepresentationPage";
import CustomersPage from "./modules/customers/pages/CustomersPage";
import CustomerFormPage from "./modules/customers/pages/CustomerFormPage";
import CustomersImportPage from "./modules/customers/pages/CustomersImportPage";
import SuppliersPage from "./modules/suppliers/pages/SuppliersPage";
import SupplierFormPage from "./modules/suppliers/pages/SupplierFormPage";
import SuppliersImportPage from "./modules/suppliers/pages/SuppliersImportPage";
import EmployeesPage from "./modules/employees/pages/EmployeesPage";
import EmployeeFormPage from "./modules/employees/pages/EmployeeFormPage";
import ReceivedInvoicesListPage from "./modules/receivedInvoices/pages/ReceivedInvoicesListPage";
import ReceivedInvoiceFormPage from "./modules/receivedInvoices/pages/ReceivedInvoiceFormPage";
import ReceivedInvoiceDetailPage from "./modules/receivedInvoices/pages/ReceivedInvoiceDetailPage";
import ReceivedInvoicesImportPage from "./modules/receivedInvoices/pages/ReceivedInvoicesImportPage";
import ReceivedInvoicesBulkEventsPage from "./modules/receivedInvoices/pages/ReceivedInvoicesBulkEventsPage";
import SupportDocumentsListPage from "./modules/supportDocuments/pages/SupportDocumentsListPage";
import SupportDocumentFormPage from "./modules/supportDocuments/pages/SupportDocumentFormPage";
import SupportDocumentDetailPage from "./modules/supportDocuments/pages/SupportDocumentDetailPage";
import SupportDocumentRepresentationPage from "./modules/supportDocuments/pages/SupportDocumentRepresentationPage";
import PayrollsListPage from "./modules/payroll/pages/PayrollsListPage";
import PayrollFormPage from "./modules/payroll/pages/PayrollFormPage";
import PayrollDetailPage from "./modules/payroll/pages/PayrollDetailPage";
import ProductsPage from "./modules/products/pages/ProductsPage";
import ProductFormPage from "./modules/products/pages/ProductFormPage";
import CompanyDataSettingsPage from "./modules/settings/pages/CompanyDataSettingsPage";
import HabilitacionDianSettingsPage from "./modules/settings/pages/HabilitacionDianSettingsPage";
import ResolutionsSettingsPage from "./modules/settings/pages/ResolutionsSettingsPage";
import TaxesSettingsPage from "./modules/settings/pages/TaxesSettingsPage";
import TaxPresetFormPage from "./modules/settings/pages/TaxPresetFormPage";

const VerifyingSessionScreen = () => (
  <div className="min-h-screen flex items-center justify-center bg-neutralCustom-50">
    <p className="text-sm text-neutralCustom-500 animate-pulse">
      Verificando sesión...
    </p>
  </div>
);

// Requiere sesion activa, sin exigir que la clave temporal ya se haya
// cambiado -- usado solo por /change-password, que es la unica pantalla a la
// que un usuario con debeCambiarPassword puede entrar.
const RequireSession = ({ children }) => {
  const { user, loading } = useAuthStore();

  if (loading) return <VerifyingSessionScreen />;
  if (!user) return <Navigate to="/login" replace />;

  return children;
};

// Orden de los pasos obligatorios del primer ingreso: primero cambiar la
// clave temporal, despues aceptar terminos y politica de datos (tambien se
// vuelve a pedir cuando se publica una version nueva de los textos).
const ProtectedRoute = ({ children }) => {
  const { debeCambiarPassword, profile } = useAuthStore();

  let content = (
    <EmpresaProvider>
      <PlanGate>{children}</PlanGate>
    </EmpresaProvider>
  );
  if (debeCambiarPassword) content = <Navigate to="/change-password" replace />;
  else if (profile?.terminos_pendientes) content = <Navigate to="/accept-terms" replace />;

  return <RequireSession>{content}</RequireSession>;
};

export default function App() {
  const { restoreSession } = useAuthStore();

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />

        <Route
          path="/change-password"
          element={
            <RequireSession>
              <ChangePasswordPage />
            </RequireSession>
          }
        />

        <Route
          path="/accept-terms"
          element={
            <RequireSession>
              <AcceptTermsPage />
            </RequireSession>
          }
        />

        <Route
          path="/dashboard"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />

        <Route
          path="/caja"
          element={
            <ProtectedRoute>
              <CajaLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<VenderPage />} />
          <Route path="cobrar" element={<CobrarPage />} />
          <Route path="ventas" element={<VentasPage />} />
          <Route path="ventas/:id" element={<VentaPage />} />
          <Route path="turno" element={<TurnoPage />} />
          <Route path="turnos/:id" element={<TurnoDetallePage />} />
          <Route path="precios" element={<PreciosPage />} />
        </Route>

        <Route
          path="/quotes"
          element={
            <ProtectedRoute>
              <QuotesListPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/quotes/new"
          element={
            <ProtectedRoute>
              <QuoteFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/quotes/:id/edit"
          element={
            <ProtectedRoute>
              <QuoteFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/quotes/:id"
          element={
            <ProtectedRoute>
              <QuoteDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/invoices"
          element={
            <ProtectedRoute>
              <InvoicesListPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/invoices/new"
          element={
            <ProtectedRoute>
              <InvoiceFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/invoices/:id/edit"
          element={
            <ProtectedRoute>
              <InvoiceFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/invoices/:id"
          element={
            <ProtectedRoute>
              <InvoiceDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/invoices/:id/representacion"
          element={
            <ProtectedRoute>
              <InvoiceRepresentationPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/invoices/:facturaId/credit-notes/new"
          element={
            <ProtectedRoute>
              <CreditNoteFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/credit-notes"
          element={
            <ProtectedRoute>
              <CreditNotesListPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/credit-notes/:id/edit"
          element={
            <ProtectedRoute>
              <CreditNoteFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/credit-notes/:id/representacion"
          element={
            <ProtectedRoute>
              <CreditNoteRepresentationPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/credit-notes/:id"
          element={
            <ProtectedRoute>
              <CreditNoteDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/invoices/:facturaId/debit-notes/new"
          element={
            <ProtectedRoute>
              <DebitNoteFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/debit-notes"
          element={
            <ProtectedRoute>
              <DebitNotesListPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/debit-notes/:id/edit"
          element={
            <ProtectedRoute>
              <DebitNoteFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/debit-notes/:id/representacion"
          element={
            <ProtectedRoute>
              <DebitNoteRepresentationPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/debit-notes/:id"
          element={
            <ProtectedRoute>
              <DebitNoteDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/customers"
          element={
            <ProtectedRoute>
              <CustomersPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/customers/new"
          element={
            <ProtectedRoute>
              <CustomerFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/customers/import"
          element={
            <ProtectedRoute>
              <CustomersImportPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/customers/:id/edit"
          element={
            <ProtectedRoute>
              <CustomerFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/suppliers"
          element={
            <ProtectedRoute>
              <SuppliersPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/suppliers/new"
          element={
            <ProtectedRoute>
              <SupplierFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/suppliers/import"
          element={
            <ProtectedRoute>
              <SuppliersImportPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/suppliers/:id/edit"
          element={
            <ProtectedRoute>
              <SupplierFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/employees"
          element={
            <ProtectedRoute>
              <EmployeesPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/employees/new"
          element={
            <ProtectedRoute>
              <EmployeeFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/employees/:id/edit"
          element={
            <ProtectedRoute>
              <EmployeeFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/received-invoices"
          element={
            <ProtectedRoute>
              <ReceivedInvoicesListPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/received-invoices/new"
          element={
            <ProtectedRoute>
              <ReceivedInvoiceFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/received-invoices/import"
          element={
            <ProtectedRoute>
              <ReceivedInvoicesImportPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/received-invoices/bulk-events"
          element={
            <ProtectedRoute>
              <ReceivedInvoicesBulkEventsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/received-invoices/:id"
          element={
            <ProtectedRoute>
              <ReceivedInvoiceDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/support-documents"
          element={
            <ProtectedRoute>
              <SupportDocumentsListPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/support-documents/new"
          element={
            <ProtectedRoute>
              <SupportDocumentFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/support-documents/:id/edit"
          element={
            <ProtectedRoute>
              <SupportDocumentFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/support-documents/:id/representacion"
          element={
            <ProtectedRoute>
              <SupportDocumentRepresentationPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/support-documents/:id"
          element={
            <ProtectedRoute>
              <SupportDocumentDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/payroll"
          element={
            <ProtectedRoute>
              <PayrollsListPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/payroll/new"
          element={
            <ProtectedRoute>
              <PayrollFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/payroll/:id/edit"
          element={
            <ProtectedRoute>
              <PayrollFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/payroll/:id"
          element={
            <ProtectedRoute>
              <PayrollDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/products"
          element={
            <ProtectedRoute>
              <ProductsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/products/new"
          element={
            <ProtectedRoute>
              <ProductFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/products/:id/edit"
          element={
            <ProtectedRoute>
              <ProductFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/credits"
          element={
            <ProtectedRoute>
              <CreditsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/credits/new"
          element={
            <ProtectedRoute>
              <CreditNewPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/credits/:clienteId"
          element={
            <ProtectedRoute>
              <CreditClientPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings/point-of-sale"
          element={
            <ProtectedRoute>
              <PuntoVentaSettingsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/purchases"
          element={
            <ProtectedRoute>
              <PurchasesPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/purchases/cufe"
          element={
            <ProtectedRoute>
              <PurchaseCufePage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/purchases/new"
          element={
            <ProtectedRoute>
              <PurchaseFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/purchases/:id"
          element={
            <ProtectedRoute>
              <PurchaseDetailPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/purchases/:id/edit"
          element={
            <ProtectedRoute>
              <PurchaseFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/inventory"
          element={
            <ProtectedRoute>
              <InventoryPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/inventory/import"
          element={
            <ProtectedRoute>
              <InventoryImportPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/inventory/settings"
          element={
            <ProtectedRoute>
              <InventorySettingsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/inventory/:id"
          element={
            <ProtectedRoute>
              <InventoryProductPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/inventory/:id/adjust"
          element={
            <ProtectedRoute>
              <InventoryAdjustPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings/company"
          element={
            <ProtectedRoute>
              <CompanyDataSettingsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings/habilitacion"
          element={
            <ProtectedRoute>
              <HabilitacionDianSettingsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings/resolution"
          element={
            <ProtectedRoute>
              <ResolutionsSettingsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings/taxes"
          element={
            <ProtectedRoute>
              <TaxesSettingsPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings/taxes/new"
          element={
            <ProtectedRoute>
              <TaxPresetFormPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/settings/taxes/:id/edit"
          element={
            <ProtectedRoute>
              <TaxPresetFormPage />
            </ProtectedRoute>
          }
        />

        <Route path="/" element={<Navigate to={rutaInicio()} replace />} />
        <Route path="*" element={<Navigate to={rutaInicio()} replace />} />
      </Routes>
    </BrowserRouter>
  );
}
