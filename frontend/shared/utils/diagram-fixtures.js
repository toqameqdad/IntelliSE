(function (root) {
    const layout = root.IntelliSEDiagramLayout;
    function createDiagramFixture(type) {
        if (type === "context") return layout.layoutContext({
            nodes: [
                { id: "system", type: "system", label: "IntelliSE Student Services", x: 0, y: 0 },
                { id: "student", type: "entity", label: "Student", x: 0, y: 0 },
                { id: "instructor", type: "entity", label: "Instructor", x: 0, y: 0 },
                { id: "admin", type: "entity", label: "University Administrator", x: 0, y: 0 },
                { id: "identity", type: "entity", label: "Identity Provider", x: 0, y: 0 }
            ],
            edges: [
                { id: "student-in", source: "student", target: "system", label: "Authentication and course registration requests" },
                { id: "student-out", source: "system", target: "student", label: "Schedules, grades, attendance, and announcements" },
                { id: "teacher-in", source: "instructor", target: "system", label: "Course updates, attendance, and grade submissions" },
                { id: "teacher-out", source: "system", target: "instructor", label: "Class rosters and student progress reports" },
                { id: "admin-in", source: "admin", target: "system", label: "Account, course, and schedule management" },
                { id: "admin-out", source: "system", target: "admin", label: "Enrollment and academic summary reports" },
                { id: "id-in", source: "system", target: "identity", label: "Credential validation request" },
                { id: "id-out", source: "identity", target: "system", label: "Verified identity and access claims" }
            ]
        });
        if (type === "useCase") {
            const nodes = [
                { id: "student", type: "actor", label: "Student", x: 95, y: 210 },
                { id: "instructor", type: "actor", label: "Instructor", x: 95, y: 480 },
                { id: "admin", type: "actor", label: "Administrator", x: 705, y: 345 },
                { id: "browse", type: "useCase", label: "Browse and Register for Courses", x: 400, y: 145 },
                { id: "viewgrades", type: "useCase", label: "View Grades and Attendance", x: 400, y: 250 },
                { id: "managecourse", type: "useCase", label: "Manage Courses and Sections", x: 400, y: 355 },
                { id: "publish", type: "useCase", label: "Publish Schedules and Reports", x: 400, y: 460 }
            ];
            const edges = [
                { id: "association-1", source: "student", target: "browse", label: "" },
                { id: "association-2", source: "student", target: "viewgrades", label: "" },
                { id: "association-3", source: "instructor", target: "viewgrades", label: "" },
                { id: "association-4", source: "instructor", target: "managecourse", label: "" },
                { id: "association-5", source: "admin", target: "managecourse", label: "" },
                { id: "association-6", source: "admin", target: "publish", label: "" },
                { id: "include-1", source: "browse", target: "viewgrades", label: "includes" },
                { id: "extend-2", source: "managecourse", target: "publish", label: "extends" }
            ];
            return layout.layoutUseCase({ nodes, edges, systemName: "University Management System" });
        }
        if (type === "activity") return {
            nodes: [
                { id: "start", type: "start", label: "", x: 400, y: 55 },
                { id: "authenticate", type: "activity", label: "Authenticate user", x: 400, y: 170 },
                { id: "decision", type: "decision", label: "Access valid?", x: 400, y: 290 },
                { id: "fork", type: "fork", label: "", x: 400, y: 370 },
                { id: "show", type: "activity", label: "Display student dashboard", x: 400, y: 430 },
                { id: "retry", type: "activity", label: "Request sign-in again", x: 100, y: 430 },
                { id: "notices", type: "activity", label: "Load university announcements", x: 650, y: 430 },
                { id: "join", type: "join", label: "", x: 400, y: 520 },
                { id: "end", type: "end", label: "", x: 400, y: 650 }
            ],
            edges: [
                { id: "flow-1", source: "start", target: "authenticate", label: "" },
                { id: "flow-2", source: "authenticate", target: "decision", label: "" },
                { id: "flow-yes", source: "decision", target: "fork", label: "Yes" },
                { id: "flow-no", source: "decision", target: "retry", label: "No" },
                { id: "flow-fork-show", source: "fork", target: "show", label: "" },
                { id: "flow-fork-notices", source: "fork", target: "notices", label: "" },
                { id: "flow-show-join", source: "show", target: "join", label: "" },
                { id: "flow-notices-join", source: "notices", target: "join", label: "" },
                { id: "flow-3", source: "join", target: "end", label: "" },
                { id: "flow-back", source: "retry", target: "authenticate", label: "Try again" }
            ]
        };
        return layout.layoutObject({
            nodes: [
                { id: "student1", type: "object", label: "student17 : Student", attributes: ["studentId = 1042", "year = Senior"], x: 240, y: 160 },
                { id: "course1", type: "object", label: "course42 : CourseSection", attributes: ["courseCode = CS-402", "capacity = 32"], x: 560, y: 160 },
                { id: "enrollment1", type: "object", label: "enrollment87 : Enrollment", attributes: ["status = Active"], x: 240, y: 360 },
                { id: "instructor1", type: "object", label: "instructor8 : Instructor", attributes: ["department = Computing"], x: 560, y: 360 }
            ],
            edges: [
                { id: "link-1", source: "student1", target: "enrollment1", label: "owns" },
                { id: "link-2", source: "enrollment1", target: "course1", label: "references" },
                { id: "link-3", source: "instructor1", target: "course1", label: "teaches" }
            ]
        });
    }

    root.IntelliSEDiagramFixtures = { create: createDiagramFixture };
})(typeof window === 'undefined' ? globalThis : window);
