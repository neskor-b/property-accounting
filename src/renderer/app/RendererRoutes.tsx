import { Routes, Route, useNavigate, useParams } from 'react-router-dom';
import { InventoryCardPage, InventoryPage } from '../../features/inventory';

export function RendererRoutes() {
  const navigate = useNavigate();
  return (
    <Routes>
      <Route path="/inventory" element={<InventoryPage openInventoryCard={(inventoryId) => navigate(`/inventory/${encodeURIComponent(inventoryId)}`)} />} />
      <Route path="/inventory/:inventoryId" element={<InventoryRouteCard />} />
      <Route path="*" element={<WelcomePage />} />
    </Routes>
  );
}

function InventoryRouteCard() {
  const { inventoryId } = useParams();
  return inventoryId ? <InventoryCardPage inventoryId={inventoryId} /> : null;
}

function WelcomePage() {
  return (
    <section className="welcome-card" aria-labelledby="page-title">
      <h1 id="page-title">Облік майна</h1>
      <p>Керуйте майном, операціями та документами в одному місці.</p>
    </section>
  );
}
