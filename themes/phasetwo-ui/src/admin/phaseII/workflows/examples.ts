/** Starting points offered in the builder's Examples menu. Loading one replaces the canvas. */
export interface WorkflowExample {
  /** Message keys for the menu; the YAML itself stays in English, as an admin would write it. */
  titleKey: string;
  descriptionKey: string;
  /** The empty starting point, left out of the empty-canvas suggestions. */
  blank?: boolean;
  yaml: string;
}

export const EXAMPLES: WorkflowExample[] = [
  {
    titleKey: "wfbExampleContractor",
    descriptionKey: "wfbExampleContractorDesc",
    yaml: `name: Time-boxed contractor access
on: user-group-membership-added(/Contractors)
steps:
  - uses: grant-role
    with:
      role: contractor
  - uses: add-required-action
    with:
      action: UPDATE_PASSWORD
  - uses: revoke-role
    after: 90d
    with:
      role: contractor
  - uses: disable-user
`,
  },
  {
    titleKey: "wfbExampleRotation",
    descriptionKey: "wfbExampleRotationDesc",
    yaml: `name: Onboarding new users
on: user-created
steps:
  - uses: notify-user
    with:
      message: |
        <p>Dear \${user.firstName} \${user.lastName}, </p>

        <p>Welcome to \${realm.displayName}!</p>
  - uses: add-required-action
    after: 30d
    with:
      action: UPDATE_PASSWORD
  - uses: restart
    with:
      position: 1
`,
  },
  {
    titleKey: "wfbExampleEngineers",
    descriptionKey: "wfbExampleEngineersDesc",
    yaml: `name: Onboarding new engineers
on: user-created
if: has-user-attribute(department=engineering)
steps:
  - uses: notify-user
    with:
      subject: Welcome to Engineering!
      message: |
        <p>Hi \${user.firstName},</p>

        <p>Welcome to the engineering team at \${realm.displayName}!</p>
  - uses: grant-role
    with:
      role: developer
  - uses: join-group
    with:
      group: /Engineering
`,
  },
  {
    titleKey: "wfbExampleInactive",
    descriptionKey: "wfbExampleInactiveDesc",
    yaml: `name: Track inactive users
on: user-authenticated
concurrency:
  restart-in-progress: true
steps:
  - uses: notify-user
    after: 90d
    with:
      subject: We miss you!
      message: |
        <p>Hi \${user.firstName},</p>
        <p>It has been a while since your last login.</p>
  - uses: notify-user
    after: 60d
    with:
      subject: Your account will be disabled soon
      message: |
        <p>Your account will be disabled in \${workflow.daysUntilNextStep} days.</p>
  - uses: disable-user
    after: 7d
  - uses: notify-user
    with:
      subject: Account disabled
      message: <p>Your account has been disabled due to inactivity.</p>
`,
  },
  {
    titleKey: "wfbExampleTempAdmin",
    descriptionKey: "wfbExampleTempAdminDesc",
    yaml: `name: Temporary admin auto-removal
on: user-role-granted(admin)
if: not has-user-attribute(permanent-admin=true)
steps:
  - uses: notify-user
    after: 7d
    with:
      subject: Admin access expiring soon
      message: <p>Your temporary admin access will be revoked in 24 hours.</p>
  - uses: revoke-role
    after: 1d
    with:
      role: admin
  - uses: notify-user
    with:
      subject: Admin access revoked
      message: <p>Your temporary admin access has been revoked as scheduled.</p>
`,
  },
  {
    titleKey: "wfbExampleOffboard",
    descriptionKey: "wfbExampleOffboardDesc",
    yaml: `name: Offboard leavers
schedule:
  after: 1d
  batch-size: 100
if: has-user-attribute(status=terminated) and not has-user-attribute(offboarded)
steps:
  - uses: set-user-attribute
    with:
      offboarded: "true"
  - uses: revoke-role
    with:
      role: [developer, deployer]
  - uses: unlink-user
    with:
      idp: "*"
  - uses: disable-user
  - uses: delete-user
    after: 30d
`,
  },
  {
    titleKey: "wfbExampleBlank",
    descriptionKey: "wfbExampleBlankDesc",
    blank: true,
    yaml: `name: New workflow
steps: []
`,
  },
];
