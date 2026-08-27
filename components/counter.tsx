"use client";

import { useState } from "react";
import { Button } from "@heroui/button";
import posthog from "posthog-js";

export const Counter = () => {
  const [count, setCount] = useState(0);

  const handlePress = () => {
    const newCount = count + 1;
    setCount(newCount);
    posthog.capture("counter_incremented", { new_count: newCount });
  };

  return (
    <Button radius="full" onPress={handlePress}>
      Count is {count}
    </Button>
  );
};
