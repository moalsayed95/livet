import React from 'react';
import { render, screen } from '@testing-library/react';
import App from './App';

test('renders LiveT translation interface', () => {
  render(<App />);
  const titleElement = screen.getByText(/LiveT Translation/i);
  expect(titleElement).toBeInTheDocument();

  const instructionElement = screen.getByText(/Natural Language Instructions/i);
  expect(instructionElement).toBeInTheDocument();

  const connectButton = screen.getByRole('button', { name: /Connect/i });
  expect(connectButton).toBeInTheDocument();
});
