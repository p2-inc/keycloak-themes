/** Starting points offered in the builder's Examples menu. Loading one replaces the canvas. */
export interface WorkflowExample {
  title: string;
  description: string;
  yaml: string;
}

export const EXAMPLES: WorkflowExample[] = [
  {
    title: "Time-boxed contractor access",
    description: "Grant a role on joining /Contractors, revoke it after 90 days, then disable.",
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
    title: "Onboarding with password rotation",
    description: "Welcome new users, then ask for a new password every 30 days.",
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
    title: "Onboarding new engineers",
    description: "Welcome users in the engineering department and give them access.",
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
    title: "Track inactive users",
    description: "Remind users who stop logging in, then disable their account.",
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
    title: "Temporary admin auto-removal",
    description: "Revoke the admin role 8 days after it is granted, with a warning.",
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
    title: "Scheduled sweep: offboard leavers",
    description: "Daily sweep that disables terminated users and deletes them after 30 days.",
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
    title: "Blank workflow",
    description: "Start over with an empty canvas.",
    yaml: `name: New workflow
steps: []
`,
  },
];
