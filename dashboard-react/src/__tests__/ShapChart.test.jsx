import React from 'react';
import { render, screen } from '@testing-library/react';
import ShapChart from '../components/ShapChart';

describe('ShapChart Component', () => {
  const mockShapData = {
    features: [
      { name: 'bytes_sent', shap_value: 0.45, feature_value: 1500 },
      { name: 'destination_port', shap_value: -0.32, feature_value: 80 },
      { name: 'duration', shap_value: 0.28, feature_value: 120.5 },
      { name: 'protocol_TCP', shap_value: 0.15, feature_value: 1 },
      { name: 'bytes_received', shap_value: -0.12, feature_value: 5000 },
    ],
    base_value: 0.5,
    prediction: 'malicious',
    confidence: 0.89,
  };

  test('renders ShapChart without crashing', () => {
    render(<ShapChart shapExplanation={mockShapData} />);
    expect(screen.getAllByText(/SHAP/i).length).toBeGreaterThan(0);
  });

  test('displays top contributing features', () => {
    render(<ShapChart shapExplanation={mockShapData} />);
    expect(screen.getByText(/bytes_sent/i)).toBeInTheDocument();
    expect(screen.getByText(/destination_port/i)).toBeInTheDocument();
  });

  test('shows positive and negative contributions', () => {
    render(<ShapChart shapExplanation={mockShapData} />);
    // Positive contribution (towards malicious)
    expect(screen.getByText(/0.45/)).toBeInTheDocument();
    // Negative contribution (towards benign)
    expect(screen.getByText(/-0.32/)).toBeInTheDocument();
  });

  test('handles empty SHAP data', () => {
    const emptyData = {
      features: [],
      base_value: 0.5,
      prediction: 'benign',
      confidence: 0.5,
    };
    render(<ShapChart shapExplanation={emptyData} />);
    expect(screen.getByText(/No.*features/i)).toBeInTheDocument();
  });

  test('displays confidence score', () => {
    render(<ShapChart shapExplanation={mockShapData} />);
    expect(screen.getByText(/89/)).toBeInTheDocument(); // 89% confidence
  });
});
