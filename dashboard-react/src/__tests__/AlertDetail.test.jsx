import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import AlertDetail from '../pages/AlertDetail';

// Mock the API
jest.mock('../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(),
    patch: jest.fn(),
  },
}));

describe('AlertDetail Page', () => {
  const mockAlert = {
    id: '123e4567-e89b-12d3-a456-426614174000',
    severity: 'high',
    attack_type: 'Port Scan',
    src_ip: '192.168.1.100',
    dst_ip: '10.0.0.1',
    src_port: 54321,
    dst_port: 80,
    protocol: 'TCP',
    confidence: 0.95,
    status: 'active',
    timestamp: '2026-10-14T10:30:00Z',
    shap_explanation: {
      features: [
        { name: 'bytes_sent', shap_value: 0.45, feature_value: 1500 },
        { name: 'destination_port', shap_value: -0.32, feature_value: 80 },
      ],
      base_value: 0.5,
      prediction: 'malicious',
      confidence: 0.95,
    },
  };

  beforeEach(() => {
    const api = require('../services/api').default;
    api.get.mockResolvedValue({ data: mockAlert });
  });

  test('renders alert details', async () => {
    render(
      <BrowserRouter>
        <AlertDetail />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Port Scan/i)).toBeInTheDocument();
    });
  });

  test('displays severity badge', async () => {
    render(
      <BrowserRouter>
        <AlertDetail />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/high/i)).toBeInTheDocument();
    });
  });

  test('shows source and destination IPs', async () => {
    render(
      <BrowserRouter>
        <AlertDetail />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/192.168.1.100/)).toBeInTheDocument();
      expect(screen.getByText(/10.0.0.1/)).toBeInTheDocument();
    });
  });

  test('displays confidence score', async () => {
    render(
      <BrowserRouter>
        <AlertDetail />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/95/).length).toBeGreaterThan(0); // 95% confidence
    });
  });

  test('renders SHAP explanation chart', async () => {
    render(
      <BrowserRouter>
        <AlertDetail />
      </BrowserRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText(/SHAP/i).length).toBeGreaterThan(0);
    });
  });
});
