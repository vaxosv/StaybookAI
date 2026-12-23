import type { Workspace } from '../../hooks/use-workspace';
import { Plus } from 'lucide-react';
import styles from './ApartmentsView.module.css';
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
  function closePropertyForm() {
    setPropertyEdit(null);
    setProperty({ name: '', address: '', notes: '' });
    setPropertyFormOpen(false);
  }
  return (
    <section className={`${propertyFormOpen ? 'card' : styles.page} ${styles.apartmentCard}`}>
      {propertyFormOpen && <button type="button" className={styles.backButton} disabled={busy} onClick={closePropertyForm}>← Back to apartments</button>}
      <div className={styles.pageHeading}>
        <h2>{propertyFormOpen ? (propertyEdit ? 'Edit apartment' : 'Add apartment') : 'Apartments'}</h2>
        {!propertyFormOpen && (
          <button
            className="primary new-stay"
            onClick={() => {
              setPropertyEdit(null);
              setProperty({ name: '', address: '', notes: '' });
              setPropertyFormOpen(true);
            }}
          >
            <Plus size={16} /> Add apartment
          </button>
        )}
      </div>
      {propertyFormOpen && (
        <>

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
                autoFocus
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
            <label className={styles.propertyNotes}>
              Notes <span>(optional)</span>
              <textarea
                maxLength={500}
                placeholder="Helpful details about this apartment"
                value={property.notes}
                onChange={(e) => setProperty({ ...property, notes: e.target.value })}
              />
            </label>
            <div className={`actions ${styles.propertyActions}`}>
              <button className="primary" disabled={busy}>
                Save apartment
              </button>
              <button
                type="button"
                onClick={closePropertyForm}
              >
                Cancel
              </button>
            </div>
          </form>
        </>
      )}
      {!propertyFormOpen && <>
      <div className={styles.propertyList}>
        {records.properties.length > 0 && <div className={styles.columnHeadings} aria-hidden="true"><span>Apartment</span><span>Address</span><span>Notes</span><span>Actions</span></div>}
        {records.properties.map((p) => (
          <div className={styles.propertyRow} key={p.id}>
            <strong className={styles.propertyName}>{p.name}</strong>
            {p.address && <div className={`${styles.propertyDetails} ${styles.propertyAddress}`}><span>Address</span><p>{p.address}</p></div>}
            {p.notes && <div className={`${styles.propertyDetails} ${styles.propertyRowNotes}`}><span>Notes</span><p>{p.notes}</p></div>}
            <button className={styles.editButton}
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
        {!records.properties.length && <p className={styles.emptyState}>No apartments yet.</p>}
      </div>
      </>}
    </section>
  );
}
