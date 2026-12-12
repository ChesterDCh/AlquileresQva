import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="container section">
      <div className="empty-state">
        <span className="eyebrow">Error 404</span>
        <h1>Esta página no existe</h1>
        <p className="muted">Quizá la dirección cambió o la propiedad ya no está disponible.</p>
        <Link to="/" className="btn btn-primary">Volver al inicio</Link>
      </div>
    </div>
  );
}
