import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UploadCloud,
  Lock,
  MapPin,
  AlertCircle,
  CheckCircle2,
  X,
  Crosshair,
  Calendar,
  Tag,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { submitReportWithProgress } from '../services/api.js';

export const REPORT_CATEGORIES = [
  'Backpack / Bag',
  'Electronics',
  'Keys',
  'Wallet / ID',
  'Accessories',
  'Books / Notes',
  'Clothing',
  'Other',
];

export const CUSTODY_STATUSES = [
  'With Finder',
  'Campus Security / Lost & Found Desk',
  'Library Front Desk',
  'Transit / Building Office',
  'Other Safe Custody',
];

const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export default function ReportForm({ mode = 'lost' }) {
  const isLost = mode === 'lost';
  const { token } = useAuth();
  const navigate = useNavigate();

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState(REPORT_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [brand, setBrand] = useState('');
  const [color, setColor] = useState('');
  const [locationText, setLocationText] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('');
  const [identifyingFeatures, setIdentifyingFeatures] = useState('');
  const [custodyStatus, setCustodyStatus] = useState(CUSTODY_STATUSES[0]);
  const [privateClues, setPrivateClues] = useState('');

  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [successReport, setSuccessReport] = useState(null);
  const [investigationSummary, setInvestigationSummary] = useState(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleFileChange(e) {
    setError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_MIME.has(file.type)) {
      setError('Unsupported image format. Please select a JPG, PNG, or WebP file.');
      e.target.value = '';
      return;
    }

    if (file.size > MAX_SIZE_BYTES) {
      setError('Image exceeds the 5 MB limit. Please choose a smaller photo.');
      e.target.value = '';
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function clearImage() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(null);
    setPreviewUrl('');
    setUploadProgress(0);
  }

  function handleUseCurrentLocation() {
    setError('');
    if (!navigator.geolocation) {
      setError('Geolocation is not supported by your browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
      },
      () => {
        setError('Unable to retrieve GPS coordinates. You can enter an approximate location manually.');
      }
    );
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    setUploadProgress(0);

    try {
      const formData = new FormData();
      formData.append('itemName', itemName.trim());
      formData.append('category', category);
      formData.append('description', description.trim());
      formData.append('brand', brand.trim());
      formData.append('color', color.trim());
      formData.append('locationText', locationText.trim());
      if (latitude.trim()) formData.append('latitude', latitude.trim());
      if (longitude.trim()) formData.append('longitude', longitude.trim());
      formData.append('eventDate', eventDate);
      formData.append('eventTime', eventTime);
      formData.append('identifyingFeatures', identifyingFeatures.trim());
      if (!isLost) {
        formData.append('custodyStatus', custodyStatus);
      }
      formData.append('privateClues', privateClues.trim());
      if (imageFile) {
        formData.append('image', imageFile);
      }

      const res = await submitReportWithProgress(mode, formData, token, setUploadProgress);
      setSuccessReport(res.report);
      setInvestigationSummary(res.investigation || null);
    } catch (err) {
      setError(err.message || 'Could not submit report. Please check your entries.');
    } finally {
      setSubmitting(false);
    }
  }

  if (successReport) {
    return (
      <div className="rounded-2xl bg-white p-8 text-slate-900 shadow-2xl">
        <div className="flex items-center gap-3 text-emerald-700">
          <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" aria-hidden="true" />
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {isLost ? 'Lost Item Report Filed' : 'Found Item Report Filed'}
            </h2>
            <p className="text-sm text-slate-600">
              Your report <span className="font-mono text-xs">{successReport.reportId}</span> is saved.
            </p>
          </div>
        </div>

        <div className="mt-6 rounded-xl bg-[#f4f6fa] p-4 text-sm text-slate-700">
          <p className="font-semibold text-slate-900">{successReport.itemName}</p>
          <p className="mt-1 text-slate-600">
            {successReport.category} • {successReport.locationText} • {successReport.eventDate}
          </p>
          {successReport.hasPrivateClues && (
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Private clues stored securely on the backend (hidden from public view).
            </p>
          )}
          {investigationSummary && (
            <p className="mt-2 text-xs font-medium text-blue-700">
              Detective Investigation: evaluated {investigationSummary.candidatesEvaluated} opposite-type report(s)
              and found {investigationSummary.matchesFound} potential match(es).
            </p>
          )}
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('/browse')}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-500"
          >
            Browse Lost &amp; Found
          </button>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl bg-white p-8 text-slate-900 shadow-2xl">
      {error && (
        <div
          role="alert"
          className="mb-6 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="report-item-name" className="block text-sm font-semibold text-slate-700">
            Item Name <span className="text-rose-600">*</span>
          </label>
          <div className="relative mt-1.5">
            <Tag className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              id="report-item-name"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={isLost ? 'e.g. Black Backpack' : 'e.g. Dark School Bag'}
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="report-category" className="block text-sm font-semibold text-slate-700">
            Category <span className="text-rose-600">*</span>
          </label>
          <select
            id="report-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {REPORT_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="report-color" className="block text-sm font-semibold text-slate-700">
            Primary Color <span className="text-rose-600">*</span>
          </label>
          <input
            id="report-color"
            type="text"
            required
            minLength={2}
            maxLength={50}
            value={color}
            onChange={(e) => setColor(e.target.value)}
            placeholder="e.g. Matte Black / Navy Blue"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="report-brand" className="block text-sm font-semibold text-slate-700">
            Brand / Model {isLost ? '(Optional)' : '(If Identifiable)'}
          </label>
          <input
            id="report-brand"
            type="text"
            maxLength={80}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            placeholder="e.g. North Face, Apple, Unidentified"
            className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="mt-5">
        <label htmlFor="report-description" className="block text-sm font-semibold text-slate-700">
          Public Description <span className="text-rose-600">*</span>
        </label>
        <textarea
          id="report-description"
          required
          minLength={10}
          maxLength={1500}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={
            isLost
              ? 'Describe appearance, size, material, and visible accessories (keep secret owner-only details in the Private Clues section below).'
              : 'Describe general appearance and where it was spotted (do not share sensitive serial numbers or hidden contents publicly).'
          }
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        />
      </div>

      <div className="mt-5 grid gap-5 sm:grid-cols-2">
        <div>
          <label htmlFor="report-location" className="block text-sm font-semibold text-slate-700">
            {isLost ? 'Last Seen Location' : 'Found Location'} <span className="text-rose-600">*</span>
          </label>
          <div className="relative mt-1.5">
            <MapPin className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
            <input
              id="report-location"
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder="e.g. College Library 2nd Floor"
              className="w-full rounded-xl border border-slate-300 py-2.5 pl-10 pr-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="report-date" className="block text-sm font-semibold text-slate-700">
              {isLost ? 'Date Lost' : 'Date Found'} <span className="text-rose-600">*</span>
            </label>
            <div className="relative mt-1.5">
              <Calendar className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" aria-hidden="true" />
              <input
                id="report-date"
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 py-2.5 pl-9 pr-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="report-time" className="block text-sm font-semibold text-slate-700">
              Approx. Time
            </label>
            <input
              id="report-time"
              type="time"
              value={eventTime}
              onChange={(e) => setEventTime(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
            />
          </div>
        </div>
      </div>

      <div className="mt-4 rounded-xl bg-[#f4f6fa] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-600">
            Optional Coordinates (Kept Private From Public Browse)
          </span>
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-500 hover:text-blue-600"
          >
            <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            Use Current Location
          </button>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <input
            type="number"
            step="any"
            aria-label="Latitude"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            placeholder="Latitude (e.g. 37.4275)"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
          <input
            type="number"
            step="any"
            aria-label="Longitude"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            placeholder="Longitude (e.g. -122.1697)"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {!isLost && (
        <div className="mt-5">
          <label htmlFor="report-custody" className="block text-sm font-semibold text-slate-700">
            Current Item Custody Status <span className="text-rose-600">*</span>
          </label>
          <select
            id="report-custody"
            value={custodyStatus}
            onChange={(e) => setCustodyStatus(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
          >
            {CUSTODY_STATUSES.map((status) => (
              <option key={status} value={status}>
                {status}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-5">
        <label htmlFor="report-features" className="block text-sm font-semibold text-slate-700">
          Additional Identifying Characteristics (Optional)
        </label>
        <input
          id="report-features"
          type="text"
          maxLength={500}
          value={identifyingFeatures}
          onChange={(e) => setIdentifyingFeatures(e.target.value)}
          placeholder="e.g. Scratched corner, reflective strap trim"
          className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        />
      </div>

      <div className="mt-6 rounded-2xl border border-blue-200 bg-blue-50/70 p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
          <Lock className="h-4 w-4 text-blue-600" aria-hidden="true" />
          <label htmlFor="report-private-clues">
            {isLost ? 'Private Ownership Clues' : 'Private Finder Verification Details'}{' '}
            {isLost && <span className="text-rose-600">*</span>}
          </label>
        </div>
        <p className="mt-1 text-xs text-slate-600">
          Stored separately from public records. Never displayed on the Browse page or shared with other users.
          Used only by backend verification workflows.
        </p>
        <textarea
          id="report-private-clues"
          required={isLost}
          minLength={isLost ? 5 : 0}
          maxLength={1000}
          rows={3}
          value={privateClues}
          onChange={(e) => setPrivateClues(e.target.value)}
          placeholder={
            isLost
              ? 'e.g. Small red keychain inside front pocket, name written on inside tag, exact lock screen wallpaper...'
              : 'e.g. Hidden serial digits, specific notebook or ID card inside compartment...'
          }
          className="mt-3 w-full rounded-xl border border-blue-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
        />
      </div>

      <div className="mt-6">
        <label htmlFor="report-image" className="block text-sm font-semibold text-slate-700">
          Item Photo (JPG, PNG, or WebP — Max 5 MB)
        </label>
        <div className="mt-2 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-[#f4f6fa] p-6 text-center">
          {previewUrl ? (
            <div className="relative inline-block">
              <img
                src={previewUrl}
                alt="Selected item preview"
                className="max-h-56 rounded-xl object-contain shadow-sm"
              />
              <button
                type="button"
                onClick={clearImage}
                aria-label="Remove selected image"
                className="absolute -right-2 -top-2 rounded-full bg-slate-900 p-1.5 text-white shadow hover:bg-rose-600"
              >
                <X className="h-4 w-4" />
              </button>
              <p className="mt-2 text-xs text-slate-600">
                {imageFile?.name} ({((imageFile?.size || 0) / 1024 / 1024).toFixed(2)} MB)
              </p>
            </div>
          ) : (
            <>
              <UploadCloud className="h-8 w-8 text-blue-600" aria-hidden="true" />
              <p className="mt-2 text-sm font-medium text-slate-700">Select an image to attach to your report</p>
              <p className="mt-1 text-xs text-slate-500">Validated on both client and backend (JPG, PNG, WebP ≤ 5 MB)</p>
              <input
                id="report-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleFileChange}
                className="mt-4 block text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:py-2 file:text-xs file:font-semibold file:text-white hover:file:bg-blue-500"
              />
            </>
          )}
        </div>
      </div>

      {submitting && uploadProgress > 0 && (
        <div className="mt-4" aria-live="polite">
          <div className="flex justify-between text-xs font-medium text-slate-600">
            <span>Uploading report...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-blue-600 transition-all"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      <div className="mt-7 flex items-center justify-end gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-xl bg-blue-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting
            ? 'Submitting Report...'
            : isLost
            ? 'Submit Lost Item Report'
            : 'Submit Found Item Report'}
        </button>
      </div>
    </form>
  );
}
