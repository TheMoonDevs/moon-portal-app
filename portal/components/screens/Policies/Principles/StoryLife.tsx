'use client';

import { useEffect } from 'react';

import { bringToLife } from './life';

/** Starts the story's motion once the page is in the browser. */
export const StoryLife = () => {
  useEffect(() => {
    const root = document.getElementById('pst');
    return root ? bringToLife(root) : undefined;
  }, []);
  return null;
};
