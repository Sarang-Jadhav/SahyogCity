/**
 * SahyogCity Frontend — Interactive Map & Citizen Location Picker (Phase 12D)
 *
 * OpenStreetMap (OSM) integration via Leaflet / React-Leaflet (100% Free & Open-Source).
 *
 * Key Architectural Improvements:
 * - NO hardcoded New Delhi default as the user's location.
 * - Distinct visual representation of Current Device Location (Blue pulsing pin) vs Complaint Location (Red draggable pin).
 * - Graceful geolocation fallback: when device location is unavailable, informs citizen and enables immediate manual map/coords placement.
 * - Nearby Complaints overlay with strict privacy masking: anonymous public report presentation only. Zero personal reporter details exposed.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Circle,
  useMapEvents,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Fix Leaflet default icon paths in Vite / Webpack bundlers
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// Red Marker: Complaint / Problem Location
const complaintPinIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-red.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
  shadowSize: [41, 41],
});

// Blue Marker: User Device / Current GPS Location
const userDeviceIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [22, 36],
  iconAnchor: [11, 36],
  popupAnchor: [1, -30],
  shadowSize: [36, 36],
});

// Orange/Gold Marker: Nearby Public Complaints
const nearbyComplaintIcon = new L.Icon({
  iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-gold.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
  iconSize: [20, 33],
  iconAnchor: [10, 33],
  popupAnchor: [1, -28],
  shadowSize: [33, 33],
});

// Neutral fallback map center (Default Indian municipal geographic reference: 20.5937, 78.9629 at zoom 5)
// Or default city center (28.6139, 77.2090) ONLY as a camera view frame, NOT assigned as user's location!
const DEFAULT_CAMERA_CENTER = [28.6139, 77.2090];
const DEFAULT_CAMERA_ZOOM = 13;

/**
 * Helper component: listens for click events on the map to update selected complaint location.
 */
function MapClickHandler({ onLocationSelect }) {
  useMapEvents({
    click(e) {
      onLocationSelect(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

/**
 * Helper component: smoothly pans the map when target center changes.
 */
function MapCenterController({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center && Array.isArray(center) && !isNaN(center[0]) && !isNaN(center[1])) {
      map.flyTo(center, zoom || map.getZoom(), { duration: 0.8 });
    }
  }, [center, zoom, map]);
  return null;
}

export default function LocationPicker({
  initialLat = null,
  initialLng = null,
  searchRadius = 1000,
  nearbyComplaints = [],
  onLocationChange,
  readOnly = false,
  title = '📍 Location Selection',
  subtitle = 'Place the red pin on the exact location of the civic issue.',
}) {
  // Complaint location coordinates (User-selected or passed)
  const [complaintLocation, setComplaintLocation] = useState(
    initialLat !== null && initialLng !== null ? [initialLat, initialLng] : null
  );

  // Device GPS coordinates (Obtained only when browser geolocation succeeds)
  const [deviceLocation, setDeviceLocation] = useState(null);

  // Manual input fields
  const [manualLat, setManualLat] = useState(initialLat !== null ? initialLat.toFixed(6) : '');
  const [manualLng, setManualLng] = useState(initialLng !== null ? initialLng.toFixed(6) : '');

  // Geolocation state
  const [geoLoading, setGeoLoading] = useState(false);
  const [geoNotice, setGeoNotice] = useState(null);
  const [mapCenter, setMapCenter] = useState(
    initialLat !== null && initialLng !== null ? [initialLat, initialLng] : DEFAULT_CAMERA_CENTER
  );
  const [mapZoom, setMapZoom] = useState(initialLat !== null ? 15 : DEFAULT_CAMERA_ZOOM);

  // Synchronize when initialLat/Lng props change
  useEffect(() => {
    if (initialLat !== null && initialLng !== null && !isNaN(initialLat) && !isNaN(initialLng)) {
      setComplaintLocation([initialLat, initialLng]);
      setManualLat(initialLat.toFixed(6));
      setManualLng(initialLng.toFixed(6));
      setMapCenter([initialLat, initialLng]);
      setMapZoom(15);
    }
  }, [initialLat, initialLng]);

  // Update complaint location handler
  const handleLocationUpdate = useCallback(
    (lat, lng) => {
      const fixedLat = parseFloat(lat.toFixed(6));
      const fixedLng = parseFloat(lng.toFixed(6));
      setComplaintLocation([fixedLat, fixedLng]);
      setManualLat(fixedLat.toString());
      setManualLng(fixedLng.toString());
      setMapCenter([fixedLat, fixedLng]);

      if (onLocationChange) {
        onLocationChange({ latitude: fixedLat, longitude: fixedLng });
      }
    },
    [onLocationChange]
  );

  // Manual coordinate entry submission
  const handleManualApply = (e) => {
    e.preventDefault();
    const lat = parseFloat(manualLat);
    const lng = parseFloat(manualLng);
    if (!isNaN(lat) && !isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      handleLocationUpdate(lat, lng);
      setGeoNotice({ type: 'success', text: `Coordinates applied: ${lat.toFixed(5)}° N, ${lng.toFixed(5)}° E` });
    } else {
      setGeoNotice({ type: 'error', text: 'Please enter valid latitude (-90 to 90) and longitude (-180 to 180).' });
    }
  };

  // Browser Geolocation integration
  const handleLocateDevice = () => {
    if (!navigator.geolocation) {
      setGeoNotice({
        type: 'warning',
        text: 'Device geolocation is not supported by your browser. Please tap the map or type coordinates manually.',
      });
      return;
    }

    setGeoLoading(true);
    setGeoNotice(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLoading(false);
        const devLat = parseFloat(pos.coords.latitude.toFixed(6));
        const devLng = parseFloat(pos.coords.longitude.toFixed(6));

        setDeviceLocation([devLat, devLng]);
        setMapCenter([devLat, devLng]);
        setMapZoom(16);

        // If complaint location hasn't been set yet, initialize complaint location to device location as a helpful starting point
        if (!complaintLocation) {
          handleLocationUpdate(devLat, devLng);
          setGeoNotice({
            type: 'success',
            text: 'Device location found! Red pin placed at your current location. You can drag it to where the issue actually is.',
          });
        } else {
          setGeoNotice({
            type: 'success',
            text: 'Device location updated (Blue marker). Your complaint location remains at the red marker.',
          });
        }
      },
      (err) => {
        setGeoLoading(false);
        let errorMsg = 'Could not access device location.';
        if (err.code === 1) {
          errorMsg = 'Location permission was denied. You can select the complaint location by tapping on the map or entering coordinates below.';
        } else if (err.code === 2) {
          errorMsg = 'Location information is currently unavailable. Please click on the map to set the issue location.';
        } else if (err.code === 3) {
          errorMsg = 'Location request timed out. Please click on the map to set the location.';
        }
        setGeoNotice({ type: 'warning', text: errorMsg });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  // Draggable red marker handlers
  const complaintDragHandlers = useMemo(
    () => ({
      dragend(e) {
        const marker = e.target;
        if (marker != null) {
          const latLng = marker.getLatLng();
          handleLocationUpdate(latLng.lat, latLng.lng);
        }
      },
    }),
    [handleLocationUpdate]
  );

  return (
    <div style={styles.container}>
      {/* Header & Controls */}
      <div style={styles.header}>
        <div>
          <h3 style={styles.title}>{title}</h3>
          <p style={styles.subtitle}>{subtitle}</p>
        </div>

        {!readOnly && (
          <button
            type="button"
            onClick={handleLocateDevice}
            disabled={geoLoading}
            style={styles.locateBtn}
            aria-label="Locate my device GPS"
          >
            {geoLoading ? '🔄 Finding Device GPS...' : '🎯 Locate My Device'}
          </button>
        )}
      </div>

      {/* Geolocation Notice Banner */}
      {geoNotice && (
        <div
          style={
            geoNotice.type === 'error'
              ? styles.errorBanner
              : geoNotice.type === 'success'
              ? styles.successBanner
              : styles.warningBanner
          }
          role="status"
        >
          {geoNotice.type === 'error' ? '❌ ' : geoNotice.type === 'success' ? '✅ ' : 'ℹ️ '}
          {geoNotice.text}
        </div>
      )}

      {/* Map Legend */}
      <div style={styles.legendBar}>
        <div style={styles.legendItem}>
          <span style={styles.legendDotRed}>🔴</span>
          <span style={styles.legendText}>
            <strong>Complaint Location</strong> (Draggable issue site)
          </span>
        </div>
        {deviceLocation && (
          <div style={styles.legendItem}>
            <span style={styles.legendDotBlue}>🔵</span>
            <span style={styles.legendText}>
              <strong>My Device</strong> (Your current GPS)
            </span>
          </div>
        )}
        {Array.isArray(nearbyComplaints) && nearbyComplaints.length > 0 && (
          <div style={styles.legendItem}>
            <span style={styles.legendDotGold}>🟡</span>
            <span style={styles.legendText}>
              <strong>Nearby Reports ({nearbyComplaints.length})</strong>
            </span>
          </div>
        )}
      </div>

      {/* Map Canvas */}
      <div style={styles.mapWrapper}>
        <MapContainer
          center={mapCenter}
          zoom={mapZoom}
          scrollWheelZoom={true}
          style={styles.map}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapCenterController center={mapCenter} zoom={mapZoom} />
          {!readOnly && <MapClickHandler onLocationSelect={handleLocationUpdate} />}

          {/* 1. Device Location Marker (Blue) */}
          {deviceLocation && (
            <>
              <Marker position={deviceLocation} icon={userDeviceIcon}>
                <Popup>
                  <div style={styles.popupContent}>
                    <strong>📱 Your Device Location</strong>
                    <p style={{ margin: '4px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                      Lat: {deviceLocation[0].toFixed(5)}, Lng: {deviceLocation[1].toFixed(5)}
                    </p>
                  </div>
                </Popup>
              </Marker>
              <Circle
                center={deviceLocation}
                radius={80}
                pathOptions={{
                  color: '#2563eb',
                  fillColor: '#3b82f6',
                  fillOpacity: 0.15,
                  weight: 1.5,
                }}
              />
            </>
          )}

          {/* 2. Complaint Location Marker (Red) */}
          {complaintLocation && (
            <>
              <Marker
                position={complaintLocation}
                draggable={!readOnly}
                eventHandlers={complaintDragHandlers}
                icon={complaintPinIcon}
              >
                <Popup>
                  <div style={styles.popupContent}>
                    <strong style={{ color: '#dc2626' }}>📍 Complaint Location</strong>
                    <br />
                    <span style={{ fontSize: '0.8rem', color: '#475569' }}>
                      Lat: {complaintLocation[0].toFixed(5)}, Lng: {complaintLocation[1].toFixed(5)}
                    </span>
                    {!readOnly && (
                      <p style={{ margin: '4px 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                        Drag to refine exact spot
                      </p>
                    )}
                  </div>
                </Popup>
              </Marker>

              {/* Search / Proximity Radius Overlay */}
              {searchRadius > 0 && (
                <Circle
                  center={complaintLocation}
                  radius={searchRadius}
                  pathOptions={{
                    color: '#ef4444',
                    fillColor: '#f87171',
                    fillOpacity: 0.08,
                    weight: 1.5,
                    dashArray: '5, 5',
                  }}
                />
              )}
            </>
          )}

          {/* 3. Nearby Public Complaints (Privacy Protected: Anonymous Public Reports Only) */}
          {Array.isArray(nearbyComplaints) &&
            nearbyComplaints.map((comp) => {
              if (comp.latitude && comp.longitude) {
                return (
                  <Marker
                    key={comp.id}
                    position={[comp.latitude, comp.longitude]}
                    icon={nearbyComplaintIcon}
                  >
                    <Popup>
                      <div style={styles.popupContent}>
                        <div style={styles.popupHeader}>
                          <span style={styles.statusTag(comp.status)}>{comp.status}</span>
                          {comp.distance_meters !== undefined && (
                            <span style={styles.distanceBadge}>
                              {comp.distance_meters < 1000
                                ? `${Math.round(comp.distance_meters)}m away`
                                : `${(comp.distance_meters / 1000).toFixed(1)}km away`}
                            </span>
                          )}
                        </div>
                        <h4 style={styles.popupTitle}>{comp.title}</h4>
                        <p style={styles.popupCategory}>
                          🏷️ {comp.category_name || 'Civic Issue'} • {comp.ward_name || 'Ward Area'}
                        </p>
                        {comp.address && <p style={styles.popupAddress}>📌 {comp.address}</p>}
                        {comp.created_at && (
                          <p style={styles.popupDate}>
                            🕒 Reported {new Date(comp.created_at).toLocaleDateString()}
                          </p>
                        )}
                      </div>
                    </Popup>
                  </Marker>
                );
              }
              return null;
            })}
        </MapContainer>
      </div>

      {/* Coordinate Display & Manual Adjustment Bar */}
      <div style={styles.footer}>
        <div style={styles.coordsGroup}>
          <div style={styles.coordinateBadge}>
            <span style={styles.coordLabel}>Selected Lat:</span>
            <code style={styles.coordValue}>
              {complaintLocation ? `${complaintLocation[0].toFixed(6)}° N` : 'Not Set'}
            </code>
          </div>
          <div style={styles.coordinateBadge}>
            <span style={styles.coordLabel}>Selected Lng:</span>
            <code style={styles.coordValue}>
              {complaintLocation ? `${complaintLocation[1].toFixed(6)}° E` : 'Not Set'}
            </code>
          </div>
        </div>

        {!readOnly && (
          <form onSubmit={handleManualApply} style={styles.manualForm}>
            <input
              type="text"
              placeholder="Latitude (e.g. 28.6139)"
              value={manualLat}
              onChange={(e) => setManualLat(e.target.value)}
              style={styles.coordInput}
              aria-label="Latitude input"
            />
            <input
              type="text"
              placeholder="Longitude (e.g. 77.2090)"
              value={manualLng}
              onChange={(e) => setManualLng(e.target.value)}
              style={styles.coordInput}
              aria-label="Longitude input"
            />
            <button type="submit" style={styles.applyBtn}>
              Set Pin
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

const styles = {
  container: {
    background: '#1e293b',
    borderRadius: '10px',
    border: '1px solid #334155',
    overflow: 'hidden',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.2)',
    margin: '12px 0',
  },
  header: {
    padding: '14px 18px',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '10px',
    borderBottom: '1px solid #334155',
    background: '#0f172a',
  },
  title: {
    margin: '0 0 2px 0',
    fontSize: '1rem',
    fontWeight: 700,
    color: '#f8fafc',
  },
  subtitle: {
    margin: 0,
    fontSize: '0.825rem',
    color: '#94a3b8',
  },
  locateBtn: {
    background: '#1d4ed820',
    color: '#38bdf8',
    border: '1px solid #0284c7',
    padding: '6px 12px',
    borderRadius: '6px',
    fontSize: '0.825rem',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all 0.15s ease',
  },
  warningBanner: {
    background: '#451a03',
    color: '#fde68a',
    padding: '8px 16px',
    fontSize: '0.8rem',
    borderBottom: '1px solid #78350f',
  },
  errorBanner: {
    background: '#450a0a',
    color: '#fca5a5',
    padding: '8px 16px',
    fontSize: '0.8rem',
    borderBottom: '1px solid #7f1d1d',
  },
  successBanner: {
    background: '#052e16',
    color: '#86efac',
    padding: '8px 16px',
    fontSize: '0.8rem',
    borderBottom: '1px solid #14532d',
  },
  legendBar: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '14px',
    padding: '8px 16px',
    background: '#0b1329',
    borderBottom: '1px solid #1e293b',
  },
  legendItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  legendDotRed: { fontSize: '0.8rem' },
  legendDotBlue: { fontSize: '0.8rem' },
  legendDotGold: { fontSize: '0.8rem' },
  legendText: {
    fontSize: '0.75rem',
    color: '#cbd5e1',
  },
  mapWrapper: {
    height: '380px',
    width: '100%',
    position: 'relative',
    background: '#0f172a',
  },
  map: {
    height: '100%',
    width: '100%',
  },
  footer: {
    padding: '10px 16px',
    background: '#0f172a',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: '10px',
    borderTop: '1px solid #334155',
  },
  coordsGroup: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
  },
  coordinateBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    fontSize: '0.8rem',
  },
  coordLabel: {
    color: '#64748b',
    fontWeight: 500,
  },
  coordValue: {
    background: '#1e293b',
    color: '#38bdf8',
    padding: '2px 6px',
    borderRadius: '4px',
    fontFamily: 'monospace',
    fontWeight: 600,
    fontSize: '0.8rem',
  },
  manualForm: {
    display: 'flex',
    gap: '6px',
    alignItems: 'center',
  },
  coordInput: {
    width: '120px',
    padding: '5px 8px',
    fontSize: '0.8rem',
    border: '1px solid #334155',
    borderRadius: '4px',
    background: '#1e293b',
    color: '#f8fafc',
  },
  applyBtn: {
    background: '#2563eb',
    color: '#ffffff',
    border: 'none',
    padding: '5px 12px',
    borderRadius: '4px',
    fontSize: '0.8rem',
    fontWeight: 600,
    cursor: 'pointer',
  },
  popupContent: {
    minWidth: '200px',
    fontSize: '0.825rem',
  },
  popupHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '6px',
  },
  statusTag: (status) => ({
    display: 'inline-block',
    padding: '2px 6px',
    borderRadius: '4px',
    fontSize: '0.7rem',
    fontWeight: 700,
    background: status === 'RESOLVED' ? '#dcfce7' : status === 'IN_PROGRESS' ? '#dbeafe' : '#fef3c7',
    color: status === 'RESOLVED' ? '#15803d' : status === 'IN_PROGRESS' ? '#1d4ed8' : '#b45309',
  }),
  distanceBadge: {
    fontSize: '0.7rem',
    fontWeight: 600,
    color: '#475569',
    background: '#f1f5f9',
    padding: '2px 6px',
    borderRadius: '4px',
  },
  popupTitle: {
    margin: '4px 0',
    fontSize: '0.875rem',
    fontWeight: 700,
    color: '#0f172a',
  },
  popupCategory: {
    margin: '2px 0',
    color: '#64748b',
    fontSize: '0.75rem',
  },
  popupAddress: {
    margin: '3px 0 0 0',
    color: '#334155',
    fontSize: '0.75rem',
  },
  popupDate: {
    margin: '3px 0 0 0',
    color: '#94a3b8',
    fontSize: '0.7rem',
  },
};
