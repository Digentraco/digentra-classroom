import { EnterpriseSnapshot } from "./types";

const waterCycleTemplateResource = {
  id: "res_template_water_cycle",
  title: "The Water Cycle",
  subtitle: "Grade 4 Science Worksheet",
  gradeLevel: "Grade 4",
  subject: "Science",
  resourceType: "Worksheet",
  teacherNote:
    "Teacher note: Please review the generated content and answer key before classroom use.",
  studentInstructions:
    "Read the passage, review the vocabulary, and answer each question in complete sentences when needed.",
  sections: [
    {
      heading: "Reading Passage",
      body:
        "Water is always moving around Earth. The water cycle explains how water travels from oceans, lakes, rivers, and land into the air and back again. Heat from the Sun causes water to evaporate and become water vapor. As the vapor rises and cools, it condenses into tiny droplets that form clouds. When the droplets become heavy, they fall as precipitation. Water then collects in oceans, lakes, rivers, and underground, where the cycle can begin again."
    },
    {
      heading: "Quick Activity",
      items: [
        "Circle the vocabulary words in the passage.",
        "Underline one sentence that explains how clouds form.",
        "Draw arrows to show the order of the water cycle."
      ]
    }
  ],
  questions: [
    {
      number: 1,
      type: "multiple_choice",
      question: "What does evaporation mean?",
      options: [
        "Water changes into water vapor",
        "Clouds turn into rain",
        "Water freezes into ice",
        "Rain soaks into soil"
      ],
      answer: "Water changes into water vapor"
    },
    {
      number: 2,
      type: "short_answer",
      question: "How does the Sun help the water cycle?",
      answer: "The Sun warms water and helps it evaporate."
    },
    {
      number: 3,
      type: "fill_blank",
      question: "Water vapor cools and forms clouds during _____.",
      answer: "condensation"
    },
    {
      number: 4,
      type: "true_false",
      question: "True or false: Precipitation can be rain, snow, sleet, or hail.",
      answer: "True"
    },
    {
      number: 5,
      type: "short_answer",
      question: "What happens during collection?",
      answer: "Water gathers in places such as rivers, lakes, oceans, and groundwater."
    },
    {
      number: 6,
      type: "multiple_choice",
      question: "Which part of the water cycle makes clouds?",
      options: ["Condensation", "Collection", "Runoff", "Freezing"],
      answer: "Condensation"
    },
    {
      number: 7,
      type: "short_answer",
      question: "Why is the water cycle called a cycle?",
      answer: "Because water keeps moving through the same connected steps again and again."
    },
    {
      number: 8,
      type: "fill_blank",
      question: "When clouds become heavy, water falls to Earth as _____.",
      answer: "precipitation"
    },
    {
      number: 9,
      type: "multiple_choice",
      question: "Where can collected water be found?",
      options: ["Oceans", "Lakes", "Rivers", "All of these"],
      answer: "All of these"
    },
    {
      number: 10,
      type: "short_answer",
      question: "Draw or describe one path a drop of water might take.",
      answer: "Answers will vary but should include steps from the water cycle."
    }
  ],
  vocabulary: [
    {
      term: "evaporation",
      definition: "The process of liquid water changing into water vapor."
    },
    {
      term: "condensation",
      definition: "The process of water vapor cooling and forming liquid droplets."
    },
    {
      term: "precipitation",
      definition: "Water that falls from clouds as rain, snow, sleet, or hail."
    },
    {
      term: "collection",
      definition: "The step when water gathers in oceans, lakes, rivers, and the ground."
    }
  ],
  answerKey: [
    {
      number: 1,
      answer: "Water changes into water vapor",
      explanation: "Evaporation happens when liquid water becomes water vapor."
    },
    {
      number: 2,
      answer: "The Sun warms water and helps it evaporate.",
      explanation: "Heat energy from the Sun drives evaporation."
    },
    {
      number: 3,
      answer: "condensation",
      explanation: "Condensation forms tiny droplets that become clouds."
    },
    {
      number: 4,
      answer: "True",
      explanation: "Precipitation includes rain, snow, sleet, and hail."
    },
    {
      number: 5,
      answer: "Water gathers in places such as rivers, lakes, oceans, and groundwater.",
      explanation: "Collection describes water gathering before it moves again."
    },
    {
      number: 6,
      answer: "Condensation",
      explanation: "Clouds form when water vapor cools and condenses."
    },
    {
      number: 7,
      answer: "Because water keeps moving through the same connected steps again and again.",
      explanation: "A cycle repeats."
    },
    {
      number: 8,
      answer: "precipitation",
      explanation: "Precipitation is water falling from clouds."
    },
    {
      number: 9,
      answer: "All of these",
      explanation: "Collected water can be in oceans, lakes, rivers, and more."
    },
    {
      number: 10,
      answer: "Answers will vary but should include steps from the water cycle.",
      explanation: "Review for correct sequence and vocabulary."
    }
  ],
  governance: {
    evaluationId: "eval_seed_water_cycle",
    status: "cleared",
    riskLevel: "low",
    checkedAt: "2026-06-12T09:00:30.000Z",
    modelProvider: "demo",
    teacherReviewRequired: true,
    flags: [],
    provenance: {
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      source: "structured_prompt",
      inputFingerprint: "rin_seed_water_cycle"
    },
    safetyNotice: "Teacher review is required before classroom or school-wide use.",
    copyrightNotice:
      "Use only original, licensed, public-domain, or permissioned source material."
  },
  createdAt: "2026-06-12T09:00:00.000Z",
  input: {
    resourceType: "worksheet",
    subject: "science",
    gradeLevel: "Grade 4",
    difficulty: "easy",
    detailLevel: "standard",
    questionCount: 10,
    includeAnswerKey: true,
    visualStyle: "clean",
    colorMode: "black_white",
    topic: "The water cycle"
  }
} satisfies EnterpriseSnapshot["templates"][number]["resource"];

export const enterpriseSnapshot: EnterpriseSnapshot = {
  user: {
    id: "user_001",
    name: "Aylin Demir",
    email: "aylin.demir@northview.edu",
    roles: ["owner", "school_admin", "teacher", "reviewer"],
    mode: "teacher"
  },
  branding: {
    displayName: "Northview Learning Group",
    primaryColor: "#167c7a",
    secondaryColor: "#0d5d5a",
    accentColor: "#f3b449",
    footerNote: "Prepared for classroom use. Review before distribution."
  },
  exportPolicy: {
    defaultPaperSize: "letter",
    defaultPdfTheme: "clean",
    forceSchoolBranding: true,
    allowTeacherPdfThemeOverride: true,
    includeTeacherReviewNote: true,
    includeFooterNote: true,
    watermarkLabel: "Northview classroom resource",
    updatedAt: "2026-06-13T12:00:00.000Z"
  },
  launchOperationsPolicy: {
    dueSoonHours: 24,
    escalateOverdueHours: 24,
    autoReviewEnabled: true,
    notifyOnDueSoon: true,
    notifyOnOverdue: true,
    updatedAt: "2026-06-13T12:00:00.000Z"
  },
  tenant: {
    id: "tenant_northview",
    name: "Northview Learning Group",
    legalName: "Northview Learning Group LLC",
    plan: "district",
    status: "implementation",
    billingStatus: "trialing",
    billingEmail: "billing@northview.edu",
    externalCustomerId: "cus_demo_northview",
    primaryDomain: "northview.edu",
    dataRegion: "US",
    seatLimit: 250,
    studentLimit: 6000,
    contractStartAt: "2026-06-01T00:00:00.000Z",
    renewalAt: "2027-06-01T00:00:00.000Z"
  },
  organizationUnits: [
    {
      id: "org_district_northview",
      name: "Northview District",
      type: "district",
      status: "implementation",
      domain: "northview.edu",
      gradeBands: ["K-12"],
      adminUserIds: ["user_001"],
      teacherSeatLimit: 250,
      studentLimit: 6000,
      createdAt: "2026-06-01T00:00:00.000Z",
      updatedAt: "2026-06-12T10:00:00.000Z"
    },
    {
      id: "org_school_northview_elementary",
      name: "Northview Elementary",
      type: "school",
      status: "active",
      parentId: "org_district_northview",
      domain: "northview.edu",
      gradeBands: ["Grade 1-5"],
      adminUserIds: ["user_001"],
      teacherSeatLimit: 80,
      studentLimit: 1200,
      createdAt: "2026-06-01T00:00:00.000Z",
      updatedAt: "2026-06-12T10:00:00.000Z"
    },
    {
      id: "org_school_northview_middle",
      name: "Northview Middle School",
      type: "school",
      status: "implementation",
      parentId: "org_district_northview",
      domain: "northview.edu",
      gradeBands: ["Grade 6-8"],
      adminUserIds: ["teacher_002"],
      teacherSeatLimit: 70,
      studentLimit: 1600,
      createdAt: "2026-06-04T00:00:00.000Z",
      updatedAt: "2026-06-12T10:00:00.000Z"
    }
  ],
  teachers: [
    {
      id: "teacher_001",
      name: "Aylin Demir",
      email: "aylin.demir@northview.edu",
      organizationUnitId: "org_school_northview_elementary",
      roles: ["teacher", "reviewer"],
      status: "active",
      resourcesCreated: 42,
      lastActiveAt: "2026-06-12T14:25:00.000Z"
    },
    {
      id: "teacher_002",
      name: "Marcus Hill",
      email: "marcus.hill@northview.edu",
      organizationUnitId: "org_school_northview_middle",
      roles: ["teacher"],
      status: "active",
      resourcesCreated: 28,
      lastActiveAt: "2026-06-11T09:10:00.000Z"
    },
    {
      id: "teacher_003",
      name: "Sofia Chen",
      email: "sofia.chen@northview.edu",
      organizationUnitId: "org_school_northview_elementary",
      roles: ["teacher"],
      status: "invited",
      resourcesCreated: 0,
      lastActiveAt: "2026-06-10T08:00:00.000Z"
    }
  ],
  students: [
    {
      id: "student_001",
      name: "Maya K.",
      gradeLevel: "Grade 4",
      classroomId: "class_004",
      organizationUnitId: "org_school_northview_elementary",
      status: "active",
      activeAssignments: 2
    },
    {
      id: "student_002",
      name: "Omar T.",
      gradeLevel: "Grade 4",
      classroomId: "class_004",
      organizationUnitId: "org_school_northview_elementary",
      status: "active",
      activeAssignments: 1
    },
    {
      id: "student_003",
      name: "Lena P.",
      gradeLevel: "Grade 5",
      classroomId: "class_005",
      organizationUnitId: "org_school_northview_middle",
      status: "active",
      activeAssignments: 3
    }
  ],
  classrooms: [
    {
      id: "class_004",
      name: "Grade 4 Science",
      gradeLevel: "Grade 4",
      organizationUnitId: "org_school_northview_elementary",
      teacherId: "teacher_001",
      studentCount: 26,
      subjectFocus: ["science", "english_language_arts"]
    },
    {
      id: "class_005",
      name: "Grade 5 History",
      gradeLevel: "Grade 5",
      organizationUnitId: "org_school_northview_middle",
      teacherId: "teacher_002",
      studentCount: 24,
      subjectFocus: ["history", "social_studies"]
    }
  ],
  curriculumStandards: [
    {
      id: "std_sci_4_earth_01",
      tenantId: "tenant_northview",
      code: "SCI.4.ESS2.1",
      subject: "science",
      gradeBand: "Grade 4",
      strand: "Earth Systems",
      description: "Explain how water changes form and moves through Earth systems."
    },
    {
      id: "std_sci_4_vocab_02",
      tenantId: "tenant_northview",
      code: "SCI.4.VOCAB.2",
      subject: "science",
      gradeBand: "Grade 4",
      strand: "Academic Vocabulary",
      description: "Use accurate science vocabulary to describe observable processes."
    },
    {
      id: "std_hist_5_geo_01",
      tenantId: "tenant_northview",
      code: "HIST.5.GEO.1",
      subject: "history",
      gradeBand: "Grade 5",
      strand: "Geography and Civilization",
      description: "Describe how rivers and geography shaped early civilizations."
    },
    {
      id: "std_ela_4_write_01",
      tenantId: "tenant_northview",
      code: "ELA.4.W.1",
      subject: "english_language_arts",
      gradeBand: "Grade 4",
      strand: "Explanatory Writing",
      description: "Write clear explanatory responses using relevant details."
    }
  ],
  assignments: [
    {
      id: "assign_001",
      title: "The Water Cycle Worksheet",
      classroomId: "class_004",
      resourceType: "worksheet",
      dueAt: "2026-06-18T15:00:00.000Z",
      status: "assigned",
      deliveryStatus: "delivered",
      studentVisible: true,
      deliveredAt: "2026-06-12T09:00:00.000Z",
      deliveryReadiness: {
        status: "delivered",
        studentVisible: true,
        resourceReady: true,
        approvalReady: true,
        lmsReady: true,
        dueDateReady: true,
        blockers: [],
        warnings: [],
        recommendedActions: []
      },
      studentCompletionRate: 0.62,
      lmsSyncStatus: "synced",
      lmsIntegrationId: "lms_google",
      lmsName: "Google Classroom",
      lmsSyncedAt: "2026-06-12T09:03:00.000Z",
      lmsExternalUrl: "https://classroom.example.digentra.local/assignments/assign_001",
      standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02", "std_ela_4_write_01"],
      rubric: {
        id: "rubric_assign_001",
        tenantId: "tenant_northview",
        assignmentId: "assign_001",
        title: "Water Cycle Explanation Rubric",
        standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02", "std_ela_4_write_01"],
        createdAt: "2026-06-12T09:05:00.000Z",
        criteria: [
          {
            id: "crit_water_stages",
            label: "Cycle stages",
            description: "Names and explains evaporation, condensation, precipitation, and collection.",
            maxScore: 4,
            standardIds: ["std_sci_4_earth_01"]
          },
          {
            id: "crit_science_vocab",
            label: "Science vocabulary",
            description: "Uses grade-appropriate science vocabulary accurately.",
            maxScore: 3,
            standardIds: ["std_sci_4_vocab_02"]
          },
          {
            id: "crit_clear_response",
            label: "Clear response",
            description: "Writes a clear answer with relevant details.",
            maxScore: 3,
            standardIds: ["std_ela_4_write_01"]
          }
        ]
      }
    },
    {
      id: "assign_002",
      title: "Ancient Egypt Checkpoint",
      classroomId: "class_005",
      resourceType: "quiz",
      dueAt: "2026-06-20T15:00:00.000Z",
      status: "draft",
      deliveryStatus: "not_ready",
      studentVisible: false,
      deliveryReadiness: {
        status: "not_ready",
        studentVisible: false,
        resourceReady: false,
        approvalReady: false,
        lmsReady: false,
        dueDateReady: true,
        blockers: ["Attach a resource before publishing.", "Approved review is required before student delivery."],
        warnings: ["Sync to LMS after the assignment is ready."],
        recommendedActions: ["Attach an approved resource.", "Sync a connected LMS before delivery."]
      },
      studentCompletionRate: 0
    }
  ],
  studentSubmissions: [
    {
      id: "sub_001",
      tenantId: "tenant_northview",
      assignmentId: "assign_001",
      studentId: "student_001",
      studentName: "Maya K.",
      classroomId: "class_004",
      status: "reviewed",
      responseText: "Evaporation happens when the sun warms water and it changes into water vapor. Condensation makes clouds, and precipitation is rain or snow falling back down.",
      submittedAt: "2026-06-12T14:30:00.000Z",
      reviewedAt: "2026-06-12T16:10:00.000Z",
      reviewedById: "teacher_001",
      reviewedByName: "Aylin Demir",
      score: 8,
      maxScore: 10,
      masteryBand: "secure",
      rubricScores: [
        {
          criterionId: "crit_water_stages",
          label: "Cycle stages",
          score: 3,
          maxScore: 4,
          feedback: "Most stages are named and connected.",
          standardIds: ["std_sci_4_earth_01"]
        },
        {
          criterionId: "crit_science_vocab",
          label: "Science vocabulary",
          score: 3,
          maxScore: 3,
          feedback: "Vocabulary is accurate.",
          standardIds: ["std_sci_4_vocab_02"]
        },
        {
          criterionId: "crit_clear_response",
          label: "Clear response",
          score: 2,
          maxScore: 3,
          feedback: "Clear, but one detail can be expanded.",
          standardIds: ["std_ela_4_write_01"]
        }
      ],
      feedback: "Clear explanation with the key stages included. Add collection in the next revision."
    },
    {
      id: "sub_002",
      tenantId: "tenant_northview",
      assignmentId: "assign_001",
      studentId: "student_002",
      studentName: "Omar T.",
      classroomId: "class_004",
      status: "submitted",
      responseText: "The water cycle is when water goes up into clouds and then comes back as rain.",
      submittedAt: "2026-06-13T09:20:00.000Z",
      maxScore: 10
    }
  ],
  approvals: [
    {
      id: "approval_001",
      title: "Photosynthesis Infographic",
      requesterName: "Marcus Hill",
      resourceType: "infographic",
      subject: "science",
      status: "pending",
      submittedAt: "2026-06-12T11:30:00.000Z",
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      riskFlags: ["Needs curriculum lead review", "Visual diagram labels"]
    },
    {
      id: "approval_002",
      title: "Present Perfect Vocabulary Sheet",
      requesterName: "Aylin Demir",
      resourceType: "vocabulary",
      subject: "esl",
      status: "pending",
      submittedAt: "2026-06-11T16:15:00.000Z",
      organizationUnitId: "org_school_northview_middle",
      organizationUnitName: "Northview Middle School",
      riskFlags: ["Adult/general language level"]
    }
  ],
  sessionPolicyExceptionApprovals: [],
  analytics: {
    resourcesGeneratedThisMonth: 186,
    pdfExportsThisMonth: 143,
    activeTeachers: 18,
    activeStudents: 412,
    approvalQueueCount: 2,
    averageGenerationSeconds: 9.4,
    byResourceType: [
      { resourceType: "worksheet", count: 72 },
      { resourceType: "quiz", count: 44 },
      { resourceType: "vocabulary", count: 31 },
      { resourceType: "exit_ticket", count: 25 },
      { resourceType: "flashcards", count: 9 },
      { resourceType: "infographic", count: 5 }
    ]
  },
  integrations: [
    {
      id: "lms_google",
      name: "Google Classroom",
      status: "connected",
      description: "Roster sync and assignment handoff are ready."
    },
    {
      id: "lms_canvas",
      name: "Canvas",
      status: "not_connected",
      description: "Planned for district rollout."
    },
    {
      id: "lms_moodle",
      name: "Moodle",
      status: "needs_attention",
      description: "Admin approval required before syncing classes."
    }
  ],
  lmsSyncRuns: [
    {
      id: "lms_run_assign_002_failed",
      tenantId: "tenant_northview",
      assignmentId: "assign_002",
      assignmentTitle: "Ancient Egypt Checkpoint",
      classroomId: "class_005",
      classroomName: "Grade 5 History",
      integrationId: "lms_moodle",
      integrationName: "Moodle",
      status: "failed",
      attempt: 1,
      maxAttempts: 3,
      queuedAt: "2026-06-13T10:30:00.000Z",
      startedAt: "2026-06-13T10:31:00.000Z",
      completedAt: "2026-06-13T10:31:04.000Z",
      nextRetryAt: "2026-06-13T11:00:00.000Z",
      errorMessage: "Moodle requires admin approval before assignment sync.",
      triggeredById: "teacher_001",
      triggeredByName: "Aylin Demir"
    },
    {
      id: "lms_run_assign_001_synced",
      tenantId: "tenant_northview",
      assignmentId: "assign_001",
      assignmentTitle: "The Water Cycle Worksheet",
      classroomId: "class_004",
      classroomName: "Grade 4 Science",
      integrationId: "lms_google",
      integrationName: "Google Classroom",
      status: "synced",
      attempt: 1,
      maxAttempts: 3,
      queuedAt: "2026-06-12T09:02:00.000Z",
      startedAt: "2026-06-12T09:02:30.000Z",
      completedAt: "2026-06-12T09:03:00.000Z",
      externalUrl: "https://classroom.example.digentra.local/assignments/assign_001",
      triggeredById: "teacher_001",
      triggeredByName: "Aylin Demir"
    }
  ],
  aiSafetyEvaluations: [
    {
      id: "eval_seed_water_cycle",
      tenantId: "tenant_northview",
      resourceId: "res_template_water_cycle",
      resourceTitle: "The Water Cycle",
      resourceType: "Worksheet",
      subject: "Science",
      gradeLevel: "Grade 4",
      status: "cleared",
      riskLevel: "low",
      flags: [],
      teacherReviewRequired: true,
      checkedAt: "2026-06-12T09:00:30.000Z",
      generatedById: "user_001",
      generatedByName: "Aylin Demir",
      modelProvider: "demo",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      inputFingerprint: "rin_seed_water_cycle",
      sourceTopic: "The water cycle"
    },
    {
      id: "eval_seed_source_permission",
      tenantId: "tenant_northview",
      resourceId: "res_permission_review_001",
      resourceTitle: "Textbook Excerpt Practice",
      resourceType: "Worksheet",
      subject: "English / Language Arts",
      gradeLevel: "Grade 5",
      status: "needs_review",
      riskLevel: "medium",
      flags: [
        {
          code: "copyright.permission_review",
          severity: "warning",
          message:
            "The topic mentions source text or copied material. Confirm the teacher owns it, it is public domain, or permission exists before classroom distribution."
        }
      ],
      teacherReviewRequired: true,
      checkedAt: "2026-06-12T14:25:00.000Z",
      generatedById: "teacher_002",
      generatedByName: "Marcus Hill",
      modelProvider: "demo",
      promptPolicyVersion: "digentra-resource-policy-2026-06",
      inputFingerprint: "rin_seed_permission_review",
      sourceTopic: "Create a worksheet from a textbook excerpt"
    }
  ],
  sso: {
    provider: "Google Workspace",
    status: "connected",
    enforcedForStaff: true,
    enforcedForStudents: false
  },
  ssoClaimMappings: [
    {
      id: "sso_map_domain_northview_staff",
      tenantId: "tenant_northview",
      status: "enabled",
      matchType: "email_domain",
      matchValue: "northview.edu",
      assignedRoles: ["teacher"],
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      allowStudentAccess: false,
      createdAt: "2026-06-12T10:15:00.000Z",
      updatedAt: "2026-06-12T10:15:00.000Z",
      updatedByName: "Aylin Demir"
    },
    {
      id: "sso_map_group_northview_admins",
      tenantId: "tenant_northview",
      status: "enabled",
      matchType: "group",
      claimKey: "groups",
      matchValue: "northview-admins",
      assignedRoles: ["school_admin", "teacher"],
      organizationUnitId: "org_district_northview",
      organizationUnitName: "Northview District",
      allowStudentAccess: false,
      createdAt: "2026-06-12T10:20:00.000Z",
      updatedAt: "2026-06-12T10:20:00.000Z",
      updatedByName: "Aylin Demir"
    }
  ],
  idpDirectorySyncJobs: [],
  idpDirectoryEventQueue: [],
  idpDirectorySyncRuns: [],
  securityPolicy: {
    allowedEmailDomains: ["northview.edu"],
    requireApprovalBeforeSharing: true,
    allowStudentSelfAccess: true,
    defaultTemplateVisibility: "school",
    dataRetentionDays: 365,
    legalHoldEnabled: false,
    updatedAt: "2026-06-12T10:00:00.000Z"
  },
  implementationChecklist: [
    {
      id: "impl_tenant_profile",
      tenantId: "tenant_northview",
      category: "tenant_setup",
      title: "Confirm tenant profile",
      description: "Legal name, primary domain, data region, contract dates, and launch owner are set.",
      ownerRole: "owner",
      status: "completed",
      required: true,
      dueAt: "2026-06-14T17:00:00.000Z",
      completedAt: "2026-06-12T10:30:00.000Z",
      updatedAt: "2026-06-12T10:30:00.000Z"
    },
    {
      id: "impl_domain_security",
      tenantId: "tenant_northview",
      category: "identity_security",
      title: "Lock allowed domains",
      description: "Staff invitations and student access are restricted to approved school domains.",
      ownerRole: "school_admin",
      status: "completed",
      required: true,
      dueAt: "2026-06-15T17:00:00.000Z",
      completedAt: "2026-06-12T11:00:00.000Z",
      updatedAt: "2026-06-12T11:00:00.000Z"
    },
    {
      id: "impl_sso",
      tenantId: "tenant_northview",
      category: "identity_security",
      title: "Validate staff SSO",
      description: "Google Workspace, Microsoft Entra ID, or SAML sign-in is tested for staff.",
      ownerRole: "school_admin",
      status: "completed",
      required: true,
      dueAt: "2026-06-17T17:00:00.000Z",
      completedAt: "2026-06-13T09:00:00.000Z",
      updatedAt: "2026-06-13T09:00:00.000Z"
    },
    {
      id: "impl_org_structure",
      tenantId: "tenant_northview",
      category: "organization",
      title: "Confirm district and school units",
      description: "District, schools, departments, seat limits, and admin ownership are ready.",
      ownerRole: "school_admin",
      status: "in_progress",
      required: true,
      dueAt: "2026-06-18T17:00:00.000Z",
      updatedAt: "2026-06-13T12:00:00.000Z"
    },
    {
      id: "impl_roster",
      tenantId: "tenant_northview",
      category: "roster",
      title: "Import pilot roster",
      description: "Teacher seats, classroom groups, and initial student accounts are verified.",
      ownerRole: "school_admin",
      status: "in_progress",
      required: true,
      dueAt: "2026-06-19T17:00:00.000Z",
      updatedAt: "2026-06-13T12:00:00.000Z"
    },
    {
      id: "impl_billing",
      tenantId: "tenant_northview",
      category: "billing",
      title: "Approve billing and capacity limits",
      description: "Plan, billing status, seat capacity, and student capacity are approved.",
      ownerRole: "owner",
      status: "in_progress",
      required: true,
      dueAt: "2026-06-20T17:00:00.000Z",
      updatedAt: "2026-06-13T12:00:00.000Z"
    },
    {
      id: "impl_data_governance",
      tenantId: "tenant_northview",
      category: "data_governance",
      title: "Set governance defaults",
      description: "Retention, export, student data request, and review expectations are configured.",
      ownerRole: "school_admin",
      status: "completed",
      required: true,
      dueAt: "2026-06-20T17:00:00.000Z",
      completedAt: "2026-06-13T10:30:00.000Z",
      updatedAt: "2026-06-13T10:30:00.000Z"
    },
    {
      id: "impl_lms",
      tenantId: "tenant_northview",
      category: "lms",
      title: "Test LMS handoff",
      description: "A pilot assignment syncs successfully to the connected LMS integration.",
      ownerRole: "school_admin",
      status: "in_progress",
      required: false,
      dueAt: "2026-06-24T17:00:00.000Z",
      updatedAt: "2026-06-13T12:00:00.000Z"
    },
    {
      id: "impl_training",
      tenantId: "tenant_northview",
      category: "training",
      title: "Run teacher enablement",
      description: "Pilot teachers complete resource generation, PDF export, and review workflow training.",
      ownerRole: "curriculum_lead",
      status: "not_started",
      required: true,
      dueAt: "2026-06-25T17:00:00.000Z"
    }
  ],
  implementationSummary: {
    total: 9,
    completed: 4,
    blocked: 0,
    requiredRemaining: 4,
    percentComplete: 44,
    nextMilestone: "Confirm district and school units"
  },
  launchReadiness: {
    ready: false,
    generatedAt: "2026-06-13T12:00:00.000Z",
    blockers: 1,
    warnings: 1,
    requiredSteps: 8,
    completedRequiredSteps: 4,
    checks: [
      {
        id: "required_checklist",
        category: "tenant_setup",
        title: "Required rollout checklist",
        status: "blocked",
        blocking: true,
        message: "4 required implementation steps still need completion.",
        evidence: "Confirm district and school units, Import pilot roster, Approve billing and capacity limits, Run teacher enablement"
      },
      {
        id: "identity_security",
        category: "identity_security",
        title: "Staff identity security",
        status: "passed",
        blocking: true,
        message: "Staff SSO is connected and enforced.",
        evidence: "Google Workspace - connected"
      },
      {
        id: "billing_capacity",
        category: "capacity",
        title: "Billing and capacity limits",
        status: "warning",
        blocking: false,
        message: "Capacity is within limits; billing is trialing.",
        evidence: "4/250 seats, 3/6000 students"
      }
    ]
  },
  launchSlaDigests: [],
  tenantHealth: {
    score: 78,
    status: "watch",
    generatedAt: "2026-06-13T12:00:00.000Z",
    renewalAt: "2027-06-01T00:00:00.000Z",
    daysToRenewal: 353,
    signals: [
      {
        id: "health_usage",
        label: "Teacher adoption",
        status: "positive",
        scoreImpact: 8,
        message: "Resource generation and PDF export activity are active.",
        evidence: "186 resources, 143 PDFs"
      }
    ],
    recommendedActions: ["Complete rollout checklist and convert billing from trialing to active."]
  },
  serviceHealthChecks: [
    {
      id: "svc_core_api",
      tenantId: "tenant_northview",
      name: "Core API",
      category: "core_api",
      status: "operational",
      uptimePercent: 99.98,
      latencyMs: 118,
      checkedAt: "2026-06-13T12:00:00.000Z",
      ownerRole: "owner",
      evidence: ["Snapshot, audit, and resource endpoints responding.", "No active API incident."]
    },
    {
      id: "svc_ai_generation",
      tenantId: "tenant_northview",
      name: "AI Resource Generation",
      category: "ai_generation",
      status: "operational",
      uptimePercent: 99.91,
      latencyMs: 1840,
      checkedAt: "2026-06-13T12:00:00.000Z",
      ownerRole: "curriculum_lead",
      evidence: ["Generation API has fallback demo output for local preview.", "Safety evaluation queue is visible."]
    },
    {
      id: "svc_pdf_export",
      tenantId: "tenant_northview",
      name: "Printable PDF Export",
      category: "pdf_export",
      status: "operational",
      uptimePercent: 99.95,
      latencyMs: 640,
      checkedAt: "2026-06-13T12:00:00.000Z",
      ownerRole: "school_admin",
      evidence: ["US Letter and A4 export templates configured.", "Low-ink theme available."]
    },
    {
      id: "svc_lms_sync",
      tenantId: "tenant_northview",
      name: "LMS Sync",
      category: "lms_sync",
      status: "operational",
      uptimePercent: 99.7,
      latencyMs: 920,
      checkedAt: "2026-06-13T12:00:00.000Z",
      ownerRole: "school_admin",
      evidence: ["Google Classroom integration connected.", "Retry queue is monitored."]
    },
    {
      id: "svc_identity",
      tenantId: "tenant_northview",
      name: "Identity and SSO",
      category: "identity",
      status: "operational",
      uptimePercent: 99.99,
      latencyMs: 210,
      checkedAt: "2026-06-13T12:00:00.000Z",
      ownerRole: "owner",
      evidence: ["Google Workspace SSO connected.", "Session enforcement enabled for admin APIs."]
    },
    {
      id: "svc_roster",
      tenantId: "tenant_northview",
      name: "Roster Automation",
      category: "roster",
      status: "operational",
      uptimePercent: 99.88,
      latencyMs: 760,
      checkedAt: "2026-06-13T12:00:00.000Z",
      ownerRole: "school_admin",
      evidence: ["CSV and sync job workflows available.", "IdP event queue supports retries and dead-lettering."]
    },
    {
      id: "svc_reports",
      tenantId: "tenant_northview",
      name: "Reports and Evidence Export",
      category: "reports",
      status: "operational",
      uptimePercent: 99.93,
      latencyMs: 430,
      checkedAt: "2026-06-13T12:00:00.000Z",
      ownerRole: "owner",
      evidence: ["Usage, renewal, launch, and trust evidence exports available."]
    },
    {
      id: "svc_storage",
      tenantId: "tenant_northview",
      name: "Local Storage Ledger",
      category: "storage",
      status: "operational",
      uptimePercent: 99.9,
      latencyMs: 95,
      checkedAt: "2026-06-13T12:00:00.000Z",
      ownerRole: "owner",
      evidence: ["MVP stores enterprise state locally on the backend filesystem.", "Cloud file storage can be added later."]
    }
  ],
  continuityBackups: [
    {
      id: "backup_tenant_state_001",
      tenantId: "tenant_northview",
      scope: "tenant_state",
      status: "completed",
      startedAt: "2026-06-13T04:00:00.000Z",
      completedAt: "2026-06-13T04:03:00.000Z",
      storageRegion: "us-east-1",
      encrypted: true,
      retentionUntil: "2026-09-13T04:03:00.000Z",
      rpoMinutes: 60,
      recordCount: 842,
      checksum: "sha256:tenant-state-20260613",
      evidence: ["Tenant state backup completed.", "Checksum sealed for restore validation."]
    },
    {
      id: "backup_audit_log_001",
      tenantId: "tenant_northview",
      scope: "audit_log",
      status: "completed",
      startedAt: "2026-06-13T04:05:00.000Z",
      completedAt: "2026-06-13T04:06:00.000Z",
      storageRegion: "us-east-1",
      encrypted: true,
      retentionUntil: "2027-06-13T04:06:00.000Z",
      rpoMinutes: 60,
      recordCount: 128,
      checksum: "sha256:audit-log-20260613",
      evidence: ["Audit ledger backup completed.", "Tamper-evident hash chain preserved."]
    },
    {
      id: "backup_reports_001",
      tenantId: "tenant_northview",
      scope: "reports",
      status: "completed",
      startedAt: "2026-06-13T04:08:00.000Z",
      completedAt: "2026-06-13T04:10:00.000Z",
      storageRegion: "us-east-1",
      encrypted: true,
      retentionUntil: "2026-09-13T04:10:00.000Z",
      rpoMinutes: 120,
      recordCount: 36,
      checksum: "sha256:reports-20260613",
      evidence: ["Report export backup completed.", "Evidence exports retained for renewal review."]
    }
  ],
  restoreDrills: [
    {
      id: "restore_drill_001",
      tenantId: "tenant_northview",
      backupRunId: "backup_tenant_state_001",
      status: "passed",
      testedAt: "2026-06-13T05:00:00.000Z",
      testedByName: "Aylin Demir",
      rtoMinutes: 28,
      recoveredRecords: 842,
      validationSummary: "Tenant state restored into isolated validation workspace and checksum matched.",
      evidence: ["842 tenant records recovered.", "Checksum matched backup_tenant_state_001."]
    }
  ],
  legalDocuments: [
    {
      id: "legal_dpa_001",
      tenantId: "tenant_northview",
      category: "dpa",
      title: "District Data Processing Agreement",
      status: "accepted",
      version: "2026.1",
      ownerRole: "owner",
      effectiveAt: "2026-06-01T00:00:00.000Z",
      acceptedAt: "2026-06-01T09:30:00.000Z",
      expiresAt: "2027-06-01T00:00:00.000Z",
      reviewedAt: "2026-06-01T09:30:00.000Z",
      evidence: ["DPA accepted by district owner.", "Student data processing purpose is limited to classroom resource delivery."]
    },
    {
      id: "legal_privacy_001",
      tenantId: "tenant_northview",
      category: "privacy_notice",
      title: "School Privacy Notice",
      status: "accepted",
      version: "2026.1",
      ownerRole: "school_admin",
      effectiveAt: "2026-06-01T00:00:00.000Z",
      acceptedAt: "2026-06-01T09:35:00.000Z",
      reviewedAt: "2026-06-01T09:35:00.000Z",
      evidence: ["Privacy notice reviewed for teacher, student, and guardian audiences."]
    },
    {
      id: "legal_subprocessors_001",
      tenantId: "tenant_northview",
      category: "subprocessor_list",
      title: "Subprocessor List",
      status: "accepted",
      version: "2026.1",
      ownerRole: "owner",
      effectiveAt: "2026-06-01T00:00:00.000Z",
      acceptedAt: "2026-06-01T09:40:00.000Z",
      reviewedAt: "2026-06-01T09:40:00.000Z",
      evidence: ["Subprocessor list reviewed.", "OpenAI API use is routed through backend only."]
    },
    {
      id: "legal_processing_001",
      tenantId: "tenant_northview",
      category: "data_processing_terms",
      title: "Data Processing Purpose and Retention Terms",
      status: "accepted",
      version: "2026.1",
      ownerRole: "school_admin",
      effectiveAt: "2026-06-01T00:00:00.000Z",
      acceptedAt: "2026-06-01T09:42:00.000Z",
      reviewedAt: "2026-06-01T09:42:00.000Z",
      evidence: ["Retention days and data subject request workflow documented."]
    },
    {
      id: "legal_security_001",
      tenantId: "tenant_northview",
      category: "security_addendum",
      title: "Security and Incident Addendum",
      status: "accepted",
      version: "2026.1",
      ownerRole: "owner",
      effectiveAt: "2026-06-01T00:00:00.000Z",
      acceptedAt: "2026-06-01T09:45:00.000Z",
      reviewedAt: "2026-06-01T09:45:00.000Z",
      evidence: ["Incident response, audit logging, and continuity evidence obligations acknowledged."]
    }
  ],
  supportCases: [
    {
      id: "support_case_onboarding_001",
      tenantId: "tenant_northview",
      title: "Teacher onboarding session follow-up",
      description: "Curriculum lead requested help confirming the first teacher enablement session.",
      category: "training",
      priority: "p3",
      status: "resolved",
      channel: "admin_portal",
      requesterName: "Mina Carter",
      requesterRole: "curriculum_lead",
      ownerRole: "school_admin",
      ownerName: "Aylin Demir",
      createdAt: "2026-06-11T13:10:00.000Z",
      firstResponseDueAt: "2026-06-11T17:10:00.000Z",
      resolutionDueAt: "2026-06-13T17:10:00.000Z",
      firstRespondedAt: "2026-06-11T13:42:00.000Z",
      resolvedAt: "2026-06-11T15:20:00.000Z",
      slaStatus: "resolved",
      evidence: ["First response in 32 minutes.", "Teacher enablement checklist linked to launch plan."]
    },
    {
      id: "support_case_lms_001",
      tenantId: "tenant_northview",
      title: "Canvas pilot sync question",
      description: "School admin asked whether Canvas pilot sections can remain disabled until approval.",
      category: "lms",
      priority: "p3",
      status: "in_progress",
      channel: "email",
      requesterName: "Aylin Demir",
      requesterRole: "school_admin",
      ownerRole: "school_admin",
      ownerName: "Aylin Demir",
      createdAt: "2026-06-13T14:15:00.000Z",
      firstResponseDueAt: "2026-06-13T18:15:00.000Z",
      resolutionDueAt: "2026-06-17T18:15:00.000Z",
      firstRespondedAt: "2026-06-13T14:48:00.000Z",
      slaStatus: "on_track",
      evidence: ["First response in 33 minutes.", "Pilot sync remains gated by approval policy."]
    },
    {
      id: "support_case_pdf_001",
      tenantId: "tenant_northview",
      title: "Low-ink PDF export formatting",
      description: "Teacher reported that low-ink PDF exports needed clearer section borders.",
      category: "technical",
      priority: "p2",
      status: "resolved",
      channel: "chat",
      requesterName: "Sam Patel",
      requesterRole: "teacher",
      ownerRole: "school_admin",
      ownerName: "Aylin Demir",
      createdAt: "2026-06-10T08:30:00.000Z",
      firstResponseDueAt: "2026-06-10T10:30:00.000Z",
      resolutionDueAt: "2026-06-11T10:30:00.000Z",
      firstRespondedAt: "2026-06-10T08:58:00.000Z",
      resolvedAt: "2026-06-10T12:05:00.000Z",
      slaStatus: "resolved",
      evidence: ["First response in 28 minutes.", "Low-ink export policy validated after fix."]
    }
  ],
  accessibilityArtifacts: [
    {
      id: "access_wcag_ui_001",
      tenantId: "tenant_northview",
      category: "wcag_ui",
      title: "WCAG UI Checklist",
      status: "ready",
      standard: "WCAG 2.2 AA",
      ownerRole: "owner",
      reviewedAt: "2026-06-12T11:00:00.000Z",
      evidence: ["Primary teacher workflows reviewed for contrast, focus visibility, and readable typography."]
    },
    {
      id: "access_keyboard_001",
      tenantId: "tenant_northview",
      category: "keyboard_navigation",
      title: "Keyboard Navigation Review",
      status: "ready",
      standard: "WCAG 2.2.1 Keyboard",
      ownerRole: "school_admin",
      reviewedAt: "2026-06-12T11:20:00.000Z",
      evidence: ["Create, preview, history, settings, and admin routes expose keyboard-reachable controls."]
    },
    {
      id: "access_screen_reader_001",
      tenantId: "tenant_northview",
      category: "screen_reader",
      title: "Screen Reader Label Pass",
      status: "ready",
      standard: "WCAG 4.1.2 Name, Role, Value",
      ownerRole: "school_admin",
      reviewedAt: "2026-06-12T11:45:00.000Z",
      evidence: ["Buttons, chips, status pills, and form fields expose semantic labels for assisted navigation."]
    },
    {
      id: "access_pdf_001",
      tenantId: "tenant_northview",
      category: "pdf_accessibility",
      title: "Printable PDF Readability",
      status: "ready",
      standard: "Accessible print handouts",
      ownerRole: "curriculum_lead",
      reviewedAt: "2026-06-12T12:10:00.000Z",
      evidence: ["US Letter and A4 PDF themes use readable body text, clear headings, and answer keys on separate pages."]
    },
    {
      id: "access_language_001",
      tenantId: "tenant_northview",
      category: "language_access",
      title: "Plain Language and ESL Support",
      status: "ready",
      standard: "Plain-language classroom guidance",
      ownerRole: "curriculum_lead",
      reviewedAt: "2026-06-12T12:30:00.000Z",
      evidence: ["Prompt builder enforces age-appropriate language, ESL subject support, and teacher review notes."]
    },
    {
      id: "access_print_001",
      tenantId: "tenant_northview",
      category: "print_accessibility",
      title: "Low-ink Print Accessibility",
      status: "ready",
      standard: "Printer-friendly classroom materials",
      ownerRole: "school_admin",
      reviewedAt: "2026-06-12T12:45:00.000Z",
      evidence: ["Black-and-white and low-ink modes avoid dark backgrounds and keep section borders visible."]
    }
  ],
  customerSuccessPlan: {
    tenantId: "tenant_northview",
    ownerName: "Aylin Demir",
    lifecycleStage: "implementation",
    goals: [
      "Launch Grade 4-6 resource generation with approved review workflow.",
      "Validate daily SIS roster sync before activating district-wide rollout.",
      "Prepare renewal-ready usage and audit reporting."
    ],
    milestones: [
      {
        id: "success_launch_gate",
        title: "Complete enterprise launch readiness",
        ownerRole: "owner",
        status: "in_progress",
        dueAt: "2026-06-25T17:00:00.000Z"
      },
      {
        id: "success_teacher_enablement",
        title: "Run teacher enablement session",
        ownerRole: "curriculum_lead",
        status: "not_started",
        dueAt: "2026-06-28T17:00:00.000Z"
      },
      {
        id: "success_renewal_packet",
        title: "Prepare renewal evidence packet",
        ownerRole: "school_admin",
        status: "not_started",
        dueAt: "2027-04-15T17:00:00.000Z"
      }
    ],
    updatedAt: "2026-06-13T12:00:00.000Z"
  },
  dataExports: [],
  reportExports: [],
  retentionRuns: [],
  dataSubjectRequests: [
    {
      id: "dsr_001",
      tenantId: "tenant_northview",
      studentId: "student_001",
      studentName: "Maya K.",
      requesterName: "Maya K. guardian",
      requestType: "access",
      status: "open",
      reason: "Guardian requested a copy of assigned resource activity.",
      createdAt: "2026-06-13T10:30:00.000Z"
    }
  ],
  planUsage: {
    tenantId: "tenant_northview",
    plan: "district",
    billingStatus: "trialing",
    teacherSeatsUsed: 4,
    activeTeacherSeats: 2,
    invitedTeacherSeats: 2,
    teacherSeatLimit: 250,
    studentsUsed: 3,
    studentLimit: 6000,
    organizationUsage: [
      {
        organizationUnitId: "org_school_northview_elementary",
        organizationUnitName: "Northview Elementary",
        teacherSeatsUsed: 3,
        teacherSeatLimit: 80,
        studentsUsed: 2,
        studentLimit: 1200
      },
      {
        organizationUnitId: "org_school_northview_middle",
        organizationUnitName: "Northview Middle School",
        teacherSeatsUsed: 1,
        teacherSeatLimit: 70,
        studentsUsed: 1,
        studentLimit: 1600
      }
    ],
    updatedAt: "2026-06-13T12:00:00.000Z"
  },
  planLimitEvents: [],
  rosterImportRuns: [],
  rosterSyncJobs: [
    {
      id: "sync_sis_northview_daily",
      tenantId: "tenant_northview",
      source: "sis",
      providerName: "Northview SIS",
      enabled: true,
      frequency: "daily",
      mode: "dry_run",
      status: "scheduled",
      nextRunAt: "2026-06-14T06:00:00.000Z",
      samplePayload: {
        teachers: [
          {
            name: "Elena Rossi",
            email: "elena.rossi@northview.edu",
            roles: ["teacher"]
          }
        ],
        classrooms: [
          {
            name: "Grade 6 Geography Lab",
            gradeLevel: "Grade 6",
            teacherEmail: "elena.rossi@northview.edu",
            subjectFocus: ["geography"]
          }
        ],
        students: [
          {
            name: "Iris M.",
            gradeLevel: "Grade 6",
            classroomName: "Grade 6 Geography Lab"
          }
        ]
      },
      updatedAt: "2026-06-13T12:00:00.000Z"
    }
  ],
  rosterSyncRuns: [],
  rosterImportIssueQueue: [],
  adminNotifications: [
    {
      id: "notification_review_approval_001",
      tenantId: "tenant_northview",
      category: "review_queue",
      severity: "warning",
      status: "unread",
      title: "Curriculum review due soon",
      message: "Photosynthesis Infographic is waiting for curriculum lead review.",
      entityType: "review_task",
      entityId: "task_review_approval_001",
      createdAt: "2026-06-12T11:35:00.000Z"
    },
    {
      id: "notification_roster_sync_ready",
      tenantId: "tenant_northview",
      category: "roster_sync",
      severity: "info",
      status: "unread",
      title: "Roster sync schedule configured",
      message: "Northview SIS is scheduled for daily dry-run validation before launch.",
      entityType: "roster_sync",
      entityId: "sync_sis_northview_daily",
      createdAt: "2026-06-13T12:00:00.000Z"
    }
  ],
  enterpriseIncidents: [],
  launchWorkOrders: [
    {
      id: "launch_work_order_review_triage_001",
      tenantId: "tenant_northview",
      organizationUnitId: "org_district_northview",
      organizationUnitName: "Northview District",
      category: "review_triage",
      title: "Triage overdue curriculum launch reviews",
      description:
        "Review overdue approval and AI safety items before district launch sign-off.",
      priority: "urgent",
      status: "open",
      ownerUserId: "user_001",
      ownerName: "Aylin Demir",
      dueAt: "2026-06-14T16:00:00.000Z",
      sourceAction: "open_review_triage",
      createdAt: "2026-06-13T12:10:00.000Z",
      updatedAt: "2026-06-13T12:10:00.000Z"
    },
    {
      id: "launch_work_order_capacity_middle_001",
      tenantId: "tenant_northview",
      organizationUnitId: "org_school_northview_middle",
      organizationUnitName: "Northview Middle School",
      category: "capacity_plan",
      title: "Confirm middle school rollout capacity",
      description:
        "Confirm teacher seats, student roster coverage, and classroom launch owner before activation.",
      priority: "high",
      status: "in_progress",
      ownerUserId: "user_001",
      ownerName: "Aylin Demir",
      dueAt: "2026-06-15T16:00:00.000Z",
      sourceAction: "create_capacity_plan",
      createdAt: "2026-06-13T12:20:00.000Z",
      updatedAt: "2026-06-13T12:20:00.000Z"
    }
  ],
  reviewTasks: [
    {
      id: "task_review_approval_001",
      tenantId: "tenant_northview",
      approvalId: "approval_001",
      approvalRequestType: "resource",
      title: "Review Photosynthesis Infographic",
      taskType: "resource_approval",
      status: "open",
      priority: "high",
      assignedRole: "curriculum_lead",
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      dueAt: "2026-06-14T11:30:00.000Z",
      createdAt: "2026-06-12T11:35:00.000Z",
      notificationId: "notification_review_approval_001",
      slaHours: 48
    },
    {
      id: "task_review_approval_002",
      tenantId: "tenant_northview",
      approvalId: "approval_002",
      approvalRequestType: "resource",
      title: "Review Present Perfect Vocabulary Sheet",
      taskType: "resource_approval",
      status: "open",
      priority: "normal",
      assignedRole: "curriculum_lead",
      organizationUnitId: "org_school_northview_middle",
      organizationUnitName: "Northview Middle School",
      dueAt: "2026-06-13T16:15:00.000Z",
      createdAt: "2026-06-11T16:20:00.000Z",
      slaHours: 48
    }
  ],
  compliancePolicies: [
    {
      id: "policy_ai_generation_preflight",
      name: "AI generation preflight guard",
      description:
        "Reviewable AI generation preflight findings follow tenant policy while critical safety, professional-advice, and copyright requests stay blocked.",
      action: "resource.generate",
      effect: "require_approval",
      status: "enabled",
      severity: "critical",
      version: 1,
      approvalStatus: "approved",
      effectiveAt: "2026-06-17T16:00:00.000Z",
      approvedAt: "2026-06-17T16:00:00.000Z",
      approvedByName: "Aylin Demir",
      changeSummary: "Initial enterprise AI generation preflight policy.",
      updatedAt: "2026-06-17T16:00:00.000Z"
    },
    {
      id: "policy_share_requires_review",
      name: "Review before school-wide sharing",
      description: "Resources must be curriculum-approved before school or district sharing.",
      action: "resource.share",
      effect: "require_approval",
      status: "enabled",
      severity: "warning",
      updatedAt: "2026-06-12T10:00:00.000Z"
    },
    {
      id: "policy_template_publish_approval",
      name: "Approved resources only for templates",
      description: "Template library publishing is allowed only from approved review requests.",
      action: "template.publish",
      effect: "block",
      status: "enabled",
      severity: "critical",
      updatedAt: "2026-06-12T10:00:00.000Z"
    },
    {
      id: "policy_assignment_requires_review",
      name: "Approved resources only for assignments",
      description: "Classroom assignments require approved curriculum review before students receive generated resources.",
      action: "assignment.create",
      effect: "require_approval",
      status: "enabled",
      severity: "warning",
      updatedAt: "2026-06-12T10:00:00.000Z"
    },
    {
      id: "policy_assignment_delivery_gate",
      name: "Student delivery compliance gate",
      description: "Student-visible delivery is blocked until approval, AI safety, and tenant policy checks pass.",
      action: "assignment.deliver",
      effect: "block",
      status: "enabled",
      severity: "critical",
      updatedAt: "2026-06-12T10:00:00.000Z"
    },
    {
      id: "policy_student_access_toggle",
      name: "Student access follows tenant setting",
      description: "Student Mode access is blocked when tenant self-access is disabled.",
      action: "student.access",
      effect: "allow",
      status: "enabled",
      severity: "info",
      updatedAt: "2026-06-12T10:00:00.000Z"
    },
    {
      id: "policy_source_permission_notice",
      name: "Source import permission reminder",
      description: "Imported source material requires owned, public domain, or permitted content.",
      action: "source.import",
      effect: "require_approval",
      status: "enabled",
      severity: "warning",
      updatedAt: "2026-06-12T10:00:00.000Z"
    },
    {
      id: "policy_assignment_archived_unit",
      name: "No assignments to archived units",
      description: "Classroom assignments are blocked for archived school or department units.",
      action: "assignment.create",
      effect: "allow",
      status: "enabled",
      severity: "info",
      updatedAt: "2026-06-12T10:00:00.000Z"
    }
  ],
  policyDecisions: [],
  policyViolations: [],
  rolePermissions: [
    {
      role: "owner",
      label: "Owner",
      description: "Full tenant administration, billing-ready ownership, and safety controls.",
      locked: true,
      permissions: [
        "enterprise.read",
        "workspace.manage",
        "resource.generate",
        "resource.export_pdf",
        "assignment.create",
        "assignment.lms_sync",
        "assignment.review",
        "approval.submit",
        "approval.review",
        "template.publish",
        "curriculum.manage",
        "roster.manage",
        "analytics.read",
        "security.manage",
        "audit.read",
        "data.manage",
        "billing.manage",
        "reports.export",
        "implementation.manage",
        "branding.manage",
        "student.access"
      ]
    },
    {
      role: "school_admin",
      label: "School Admin",
      description: "Manages seats, access policy, analytics, review settings, and school operations.",
      permissions: [
        "enterprise.read",
        "workspace.manage",
        "resource.generate",
        "resource.export_pdf",
        "assignment.create",
        "assignment.lms_sync",
        "assignment.review",
        "approval.submit",
        "approval.review",
        "template.publish",
        "curriculum.manage",
        "roster.manage",
        "analytics.read",
        "security.manage",
        "audit.read",
        "data.manage",
        "billing.manage",
        "reports.export",
        "implementation.manage",
        "branding.manage",
        "student.access"
      ]
    },
    {
      role: "curriculum_lead",
      label: "Curriculum Lead",
      description: "Reviews resources, publishes approved templates, and reads school analytics.",
      permissions: [
        "enterprise.read",
        "resource.generate",
        "resource.export_pdf",
        "assignment.create",
        "assignment.lms_sync",
        "assignment.review",
        "approval.submit",
        "approval.review",
        "template.publish",
        "curriculum.manage",
        "analytics.read",
        "audit.read",
        "reports.export"
      ]
    },
    {
      role: "reviewer",
      label: "Reviewer",
      description: "Reviews submitted resources and keeps curriculum quality gates moving.",
      permissions: [
        "enterprise.read",
        "resource.generate",
        "resource.export_pdf",
        "approval.submit",
        "approval.review"
      ]
    },
    {
      role: "teacher",
      label: "Teacher",
      description: "Creates classroom resources, exports PDFs, submits reviews, and assigns work.",
      permissions: [
        "enterprise.read",
        "resource.generate",
        "resource.export_pdf",
        "assignment.create",
        "assignment.lms_sync",
        "assignment.review",
        "approval.submit",
        "student.access"
      ]
    },
    {
      role: "student",
      label: "Student",
      description: "Reads assigned student-mode resources only.",
      permissions: ["student.access"]
    }
  ],
  accessReviews: [],
  sessions: [
    {
      id: "session_owner_web",
      userId: "user_001",
      userName: "Aylin Demir",
      userEmail: "aylin.demir@northview.edu",
      roles: ["owner", "school_admin", "teacher", "reviewer"],
      deviceName: "Chrome on macOS",
      ipAddress: "192.168.1.7",
      status: "active",
      createdAt: "2026-06-13T09:15:00.000Z",
      lastSeenAt: "2026-06-13T14:45:00.000Z",
      expiresAt: "2026-06-14T09:15:00.000Z"
    },
    {
      id: "session_teacher_ipad",
      userId: "teacher_002",
      userName: "Marcus Hill",
      userEmail: "marcus.hill@northview.edu",
      roles: ["teacher"],
      deviceName: "Safari on iPad",
      ipAddress: "192.168.1.24",
      status: "active",
      createdAt: "2026-06-12T13:20:00.000Z",
      lastSeenAt: "2026-06-13T12:10:00.000Z",
      expiresAt: "2026-06-14T13:20:00.000Z"
    },
    {
      id: "session_reviewer_laptop",
      userId: "teacher_001",
      userName: "Aylin Demir",
      userEmail: "aylin.demir@northview.edu",
      roles: ["teacher", "reviewer"],
      deviceName: "Edge on Windows",
      ipAddress: "192.168.1.41",
      status: "active",
      createdAt: "2026-06-11T10:00:00.000Z",
      lastSeenAt: "2026-06-13T08:30:00.000Z",
      expiresAt: "2026-06-14T10:00:00.000Z"
    }
  ],
  invitations: [
    {
      id: "invite_curriculum_coach",
      tenantId: "tenant_northview",
      email: "nora.patel@northview.edu",
      name: "Nora Patel",
      roles: ["teacher", "reviewer"],
      organizationUnitId: "org_school_northview_elementary",
      status: "pending",
      tokenPreview: "NORA2026",
      invitedById: "user_001",
      invitedByName: "Aylin Demir",
      createdAt: "2026-06-13T12:00:00.000Z",
      expiresAt: "2026-06-20T12:00:00.000Z"
    }
  ],
  templates: [
    {
      id: "template_001",
      title: "The Water Cycle Worksheet Template",
      version: 1,
      currentVersionId: "tmplver_water_cycle_v1",
      resourceType: "worksheet",
      subject: "science",
      gradeBand: "Grade 4",
      visibility: "school",
      lifecycleStatus: "published",
      governanceStatus: "school_safe",
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      approved: true,
      currentVersionApprovalStatus: "approved",
      approvedVersionId: "tmplver_water_cycle_v1",
      approvedVersion: 1,
      sourceResourceId: waterCycleTemplateResource.id,
      sourceResourceTitle: waterCycleTemplateResource.title,
      usageCount: 12,
      tags: ["worksheet", "science", "water cycle", "rubric ready"],
      governanceNote: "Approved as a reusable Grade 4 science worksheet with attached rubric.",
      reviewDueAt: "2026-12-01T00:00:00.000Z",
      provenanceSummary: "Seeded by curriculum operations for school-safe worksheet assignment.",
      resource: waterCycleTemplateResource,
      standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02", "std_ela_4_write_01"],
      rubric: {
        id: "rubric_template_water_cycle",
        tenantId: "tenant_northview",
        assignmentId: "template_001",
        title: "Water Cycle Explanation Rubric",
        standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02", "std_ela_4_write_01"],
        createdAt: "2026-06-12T09:05:00.000Z",
        criteria: [
          {
            id: "crit_water_stages",
            label: "Cycle stages",
            description: "Names and explains evaporation, condensation, precipitation, and collection.",
            maxScore: 4,
            standardIds: ["std_sci_4_earth_01"]
          },
          {
            id: "crit_science_vocab",
            label: "Science vocabulary",
            description: "Uses grade-appropriate science vocabulary accurately.",
            maxScore: 3,
            standardIds: ["std_sci_4_vocab_02"]
          },
          {
            id: "crit_clear_response",
            label: "Clear response",
            description: "Writes a clear answer with relevant details.",
            maxScore: 3,
            standardIds: ["std_ela_4_write_01"]
          }
        ]
      },
      versionHistory: [
        {
          id: "tmplver_water_cycle_v0",
          tenantId: "tenant_northview",
          templateId: "template_001",
          version: 0,
          title: "Water Cycle Worksheet Draft",
          resourceType: "worksheet",
          subject: "science",
          gradeBand: "Grade 4",
          visibility: "school",
          lifecycleStatus: "published",
          governanceStatus: "school_safe",
          organizationUnitId: "org_school_northview_elementary",
          organizationUnitName: "Northview Elementary",
          approved: true,
          approvalStatus: "approved",
          sourceResourceId: waterCycleTemplateResource.id,
          sourceResourceTitle: waterCycleTemplateResource.title,
          tags: ["worksheet", "science", "water cycle"],
          governanceNote: "Initial reviewed draft retained for rollback evidence.",
          reviewDueAt: "2026-12-01T00:00:00.000Z",
          provenanceSummary: "Initial reviewed version retained by curriculum operations.",
          resource: waterCycleTemplateResource,
          standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02", "std_ela_4_write_01"],
          rubric: {
            id: "rubric_template_water_cycle_v0",
            tenantId: "tenant_northview",
            assignmentId: "template_001",
            title: "Water Cycle Explanation Rubric",
            standardIds: ["std_sci_4_earth_01", "std_sci_4_vocab_02", "std_ela_4_write_01"],
            createdAt: "2026-06-11T09:05:00.000Z",
            criteria: [
              {
                id: "crit_water_stages",
                label: "Cycle stages",
                description: "Names and explains evaporation, condensation, precipitation, and collection.",
                maxScore: 4,
                standardIds: ["std_sci_4_earth_01"]
              },
              {
                id: "crit_science_vocab",
                label: "Science vocabulary",
                description: "Uses grade-appropriate science vocabulary accurately.",
                maxScore: 3,
                standardIds: ["std_sci_4_vocab_02"]
              },
              {
                id: "crit_clear_response",
                label: "Clear response",
                description: "Writes a clear answer with relevant details.",
                maxScore: 3,
                standardIds: ["std_ela_4_write_01"]
              }
            ]
          },
          changeSummary: "Original approved worksheet template before rubric-ready metadata polish.",
          createdAt: "2026-06-11T09:00:00.000Z",
          createdById: "user_001",
          createdByName: "Aylin Demir"
        }
      ],
      changeSummary: "Rubric-ready template metadata approved for assignment pipeline.",
      versionCreatedAt: "2026-06-12T09:05:00.000Z",
      versionCreatedById: "user_001",
      versionCreatedByName: "Aylin Demir"
    },
    {
      id: "template_002",
      title: "Exit Ticket - 3 Questions",
      version: 1,
      resourceType: "exit_ticket",
      subject: "general",
      gradeBand: "All",
      visibility: "district",
      lifecycleStatus: "published",
      governanceStatus: "school_safe",
      organizationUnitId: "org_district_northview",
      organizationUnitName: "Northview District",
      approved: true,
      usageCount: 19,
      tags: ["exit ticket", "district", "quick check"],
      governanceNote: "District-approved formative assessment template.",
      reviewDueAt: "2026-12-01T00:00:00.000Z",
      provenanceSummary: "Seeded by district curriculum leadership."
    },
    {
      id: "template_003",
      title: "Science Diagram Poster",
      version: 1,
      resourceType: "infographic",
      subject: "science",
      gradeBand: "Grade 4-8",
      visibility: "private",
      lifecycleStatus: "needs_review",
      governanceStatus: "needs_review",
      organizationUnitId: "org_school_northview_elementary",
      organizationUnitName: "Northview Elementary",
      approved: false,
      usageCount: 0,
      tags: ["science", "poster", "visual"],
      governanceNote: "Awaiting curriculum review before school-wide use.",
      reviewDueAt: "2026-07-15T00:00:00.000Z",
      provenanceSummary: "Draft visual template queued for review."
    }
  ]
};
