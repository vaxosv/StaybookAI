import type { Workspace } from '../../hooks/use-workspace';
import { request } from '../../services/client';

export function ApartmentsView({ workspace }: { workspace: Workspace }) {
  const {
    propertyFormOpen,
    setPropertyEdit,
    setProperty,
    setPropertyFormOpen,
    propertyEdit,
    property,
    run,
    busy,
    records,
  } = workspace;
  return (
    <section className="card">
      <div className="row">
        <h2>Apartments</h2>
        {!propertyFormOpen && (
          <button
            className="primary"
            onClick={() => {
              setPropertyEdit(null);
              setProperty({ name: '', address: '', notes: '' });
              setPropertyFormOpen(true);
            }}
          >
            Add apartment
          </button>
        )}
      </div>
      {propertyFormOpen && (
        <>
          <p>{propertyEdit ? 'Edit apartment details.' : 'Add each place you manage.'}</p>
          <form
            className="form-grid"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                await request(
                  propertyEdit ? '/property-edit' : '/property',
                  propertyEdit ? { id: propertyEdit, data: property } : property,
                );
                setProperty({ name: '', address: '', notes: '' });
                setPropertyEdit(null);
                setPropertyFormOpen(false);
              });
            }}
          >
            <label>
              Apartment name
              <input
                required
                maxLength={500}
                placeholder="Apartment name"
                value={property.name}
                onChange={(e) => setProperty({ ...property, name: e.target.value })}
              />
            </label>
            <label>
              Address <span>(optional)</span>
              <input
                maxLength={500}
                placeholder="Street and city"
                value={property.address}
                onChange={(e) => setProperty({ ...property, address: e.target.value })}
              />
            </label>
            <label className="property-notes">
              Notes <span>(optional)</span>
              <textarea
                maxLength={500}
                placeholder="Helpful details about this apartment"
                value={property.notes}
                onChange={(e) => setProperty({ ...property, notes: e.target.value })}
              />
            </label>
            <div className="actions property-actions">
              <button className="primary" disabled={busy}>
                Save apartment
              </button>
              <button
                type="button"
                onClick={() => {
                  setPropertyEdit(null);
                  setProperty({ name: '', address: '', notes: '' });
                  setPropertyFormOpen(false);
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </>
      )}
      <div className="list">
        {records.properties.map((p) => (
          <div className="item" key={p.id}>
            <div className="property-details">
              <strong>{p.name}</strong>
              {p.address && <p>{p.address}</p>}
              {p.notes && <p>{p.notes}</p>}
            </div>
            <button
              onClick={() => {
                setProperty({ name: p.name, address: p.address, notes: p.notes });
                setPropertyEdit(p.id);
                setPropertyFormOpen(true);
              }}
            >
              Edit
            </button>
          </div>
        ))}
        {!records.properties.length && <p>No apartments yet. Add your first one to get started.</p>}
      </div>
    </section>
  );
}
