import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Crosshair, MapPin, Navigation, X } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import type { Ward } from '../types/api';

export interface MapLocationChange {
  latitude: number | null;
  longitude: number | null;
  wardId?: number | null;
  source?: 'gps' | 'click' | 'ward' | 'clear';
}

interface WardMapPickerProps {
  wards: Ward[];
  latitude: number | null;
  longitude: number | null;
  focusCenter?: { lat: number; lng: number; zoom?: number } | null;
  onChange?: (coords: MapLocationChange) => void;
  readOnly?: boolean;
  heightClass?: string;
}

function createPinIcon() {
  return L.divIcon({
    className: 'mpmrs-map-pin',
    html: `
      <div style="position:relative;width:32px;height:32px;display:flex;align-items:center;justify-content:center;">
        <span style="position:absolute;inset:0;border-radius:9999px;background:rgba(220,38,38,0.22);animation:ping 1.8s cubic-bezier(0,0,0.2,1) infinite;"></span>
        <svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 24 24" fill="#dc2626" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 3px 4px rgba(15,23,42,0.35));position:relative;">
          <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
          <circle cx="12" cy="10" r="3" fill="#ffffff"/>
        </svg>
      </div>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 30],
  });
}

export function WardMapPicker({
  wards,
  latitude,
  longitude,
  focusCenter = null,
  onChange,
  readOnly = false,
  heightClass = 'h-80',
}: WardMapPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const polygonsLayerRef = useRef<L.FeatureGroup | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const { t } = useLanguage();

  // Initialize Leaflet map once (centered across Tamil Nadu when no pin is set)
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] =
      latitude != null && longitude != null ? [latitude, longitude] : [11.1271, 78.6569];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: latitude != null && longitude != null ? 14 : 7,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const polygonsGroup = L.featureGroup().addTo(map);
    polygonsLayerRef.current = polygonsGroup;
    mapRef.current = map;

    if (!readOnly) {
      map.on('click', (evt: L.LeafletMouseEvent) => {
        const lat = Number(evt.latlng.lat.toFixed(6));
        const lng = Number(evt.latlng.lng.toFixed(6));
        onChangeRef.current?.({ latitude: lat, longitude: lng, source: 'click' });
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
      polygonsLayerRef.current = null;
      markerRef.current = null;
    };
  }, [readOnly]);

  // Smoothly pan/re-center map when user picks a municipality from dropdown
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCenter) return;
    map.flyTo([focusCenter.lat, focusCenter.lng], focusCenter.zoom ?? 12, {
      duration: 0.75,
    });
  }, [focusCenter]);

  // Render ward GeoJSON polygons whenever wards list updates
  useEffect(() => {
    const map = mapRef.current;
    const group = polygonsLayerRef.current;
    if (!map || !group) return;

    group.clearLayers();

    wards.forEach((ward) => {
      if (!ward.boundary_geojson) return;
      const geoLayer = L.geoJSON(ward.boundary_geojson as unknown as GeoJSON.GeoJsonObject, {
        style: {
          color: '#1d4ed8',
          weight: 2,
          fillColor: '#3b82f6',
          fillOpacity: 0.14,
          dashArray: '4 3',
        },
        onEachFeature: (_feature, layer) => {
          layer.bindTooltip(
            `Ward ${ward.ward_number}: ${ward.name} (${ward.municipality_code})`,
            { sticky: true, className: 'ward-tooltip' }
          );
          layer.on('mouseover', () => {
            (layer as L.Path).setStyle({ fillOpacity: 0.28, weight: 2.5 });
          });
          layer.on('mouseout', () => {
            (layer as L.Path).setStyle({ fillOpacity: 0.14, weight: 2 });
          });
          if (!readOnly) {
            layer.on('click', (evt: L.LeafletMouseEvent) => {
              L.DomEvent.stopPropagation(evt);
              const lat = Number(evt.latlng.lat.toFixed(6));
              const lng = Number(evt.latlng.lng.toFixed(6));
              onChangeRef.current?.({
                latitude: lat,
                longitude: lng,
                wardId: ward.id,
                source: 'click',
              });
            });
          }
        },
      });
      geoLayer.addTo(group);
    });

    if (!focusCenter && latitude == null && longitude == null && group.getLayers().length > 0) {
      const bounds = group.getBounds();
      if (bounds.isValid()) {
        map.fitBounds(bounds.pad(0.15), { maxZoom: 13 });
      }
    }
  }, [wards, readOnly]);

  // Sync pin marker with latitude/longitude props
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (latitude != null && longitude != null) {
      const latlng: [number, number] = [latitude, longitude];
      if (!markerRef.current) {
        markerRef.current = L.marker(latlng, { icon: createPinIcon() }).addTo(map);
      } else {
        markerRef.current.setLatLng(latlng);
      }
      map.panTo(latlng, { animate: true });
    } else if (markerRef.current) {
      markerRef.current.remove();
      markerRef.current = null;
    }
  }, [latitude, longitude]);

  const handleUseLiveLocation = () => {
    if (!navigator.geolocation) {
      setGpsStatus(t('mapGpsUnsupported'));
      return;
    }
    setLocating(true);
    setGpsStatus(t('mapGpsAcquiring'));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        onChange?.({ latitude: lat, longitude: lng, source: 'gps' });
        mapRef.current?.setView([lat, lng], 14, { animate: true });
        setGpsStatus(`${t('mapGpsLockedPrefix')} (±${Math.round(pos.coords.accuracy)}m)`);
        setLocating(false);
      },
      () => {
        setGpsStatus(t('mapGpsUnavailable'));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleFocusWard = (ward: Ward) => {
    if (ward.center_lat != null && ward.center_lng != null) {
      mapRef.current?.setView([ward.center_lat, ward.center_lng], 14, { animate: true });
      if (!readOnly) {
        onChange?.({
          latitude: Number(ward.center_lat.toFixed(6)),
          longitude: Number(ward.center_lng.toFixed(6)),
          wardId: ward.id,
          source: 'ward',
        });
        setGpsStatus(`Pinned inside ${ward.municipality_code} Ward ${ward.ward_number} (${ward.name})`);
      }
    }
  };

  return (
    <div className="space-y-2.5">
      {!readOnly && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleUseLiveLocation}
              disabled={locating}
              className="inline-flex items-center gap-1.5 rounded-lg bg-civic-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-civic-700 disabled:opacity-60"
            >
              <Crosshair className={`h-3.5 w-3.5 ${locating ? 'animate-spin' : ''}`} />
              {locating ? t('mapDetectingGps') : t('mapUseLiveGps')}
            </button>

            {wards.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-slate-500">{t('mapQuickPin')}</span>
                {wards.slice(0, 4).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => handleFocusWard(w)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:border-civic-600 hover:bg-civic-50 hover:text-civic-700"
                  >
                    <Navigation className="h-3 w-3 text-civic-600" />
                    {w.municipality_code} W{w.ward_number}
                  </button>
                ))}
              </div>
            )}
          </div>

          {latitude != null && longitude != null && (
            <button
              type="button"
              onClick={() => {
                onChange?.({ latitude: null, longitude: null, wardId: null, source: 'clear' });
                setGpsStatus(null);
              }}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
              {t('mapClearPin')}
            </button>
          )}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200 shadow-inner">
        <div ref={containerRef} className={`w-full ${heightClass}`} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div className="flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-rose-600" />
          {latitude != null && longitude != null ? (
            <span className="font-mono font-semibold text-slate-800">
              {latitude.toFixed(6)}, {longitude.toFixed(6)}
            </span>
          ) : (
            <span>{t('mapClickHint')}</span>
          )}
        </div>
        {gpsStatus && <span className="text-[11px] font-medium text-civic-700">{gpsStatus}</span>}
      </div>
    </div>
  );
}
