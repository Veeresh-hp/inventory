import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client.js';

const SettingsContext = createContext(null);

const defaultSettings = {
  company_name: 'StockFlow Warehouse',
  company_logo: '',
  company_address: '',
  phone: '',
  email: '',
  currency: '₹',
};

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(defaultSettings);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await apiRequest('/api/settings');
      if (data) setSettings(data);
    } catch {
      // keep defaults if unavailable
    }
  }, []);

  useEffect(() => {
    refreshSettings();
  }, [refreshSettings]);

  const formatCurrency = useCallback(
    (amount) => {
      const num = Number(amount) || 0;
      const symbol = settings.currency || '₹';
      return `${symbol}${num.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`;
    },
    [settings.currency]
  );

  return (
    <SettingsContext.Provider value={{ settings, setSettings, refreshSettings, formatCurrency }}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
