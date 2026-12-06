import {
  ConditionNode,
  EventNode,
  FlowEdge,
  RestartEdge,
  ScheduleNode,
  StepNode,
  WorkflowNode,
} from "./nodes";

// Module-level so React Flow gets the same objects on every render.
export const nodeTypes = {
  workflow: WorkflowNode,
  event: EventNode,
  schedule: ScheduleNode,
  condition: ConditionNode,
  step: StepNode,
};

export const edgeTypes = { flow: FlowEdge, restart: RestartEdge };
