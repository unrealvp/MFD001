import { Route, Routes } from "react-router-dom";
import { MFD001 } from "./pages/MFD001.tsx";
import { Home } from "./pages/Home.tsx";
import { NotFoundPage } from "./pages/NotFound.tsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/designplanner" element={<MFD001 />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
