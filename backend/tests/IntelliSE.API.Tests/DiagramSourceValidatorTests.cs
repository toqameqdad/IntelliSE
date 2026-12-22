using System.Text.Json;
using IntelliSE.API.Controllers;
using IntelliSE.API.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class DiagramSourceValidatorTests
{
    [Fact]
    public void Context_entities_must_be_named_in_the_approved_project_source()
    {
        const string source = "Students submit course registrations. Instructors publish course materials. Administrators manage users.";
        const string supported = """{"externalEntities":[{"id":"student","name":"Student"},{"id":"instructor","name":"Instructor"},{"id":"administrator","name":"Administrator"}]}""";
        const string unsupported = """{"externalEntities":[{"id":"customer","name":"Customer"},{"id":"payment","name":"Payment Gateway"}]}""";

        Assert.True(DiagramSourceValidator.ContextEntitiesAreGrounded(JsonDocument.Parse(supported).RootElement, source, "[]"));
        Assert.False(DiagramSourceValidator.ContextEntitiesAreGrounded(JsonDocument.Parse(unsupported).RootElement, source, "[]"));
    }

    [Fact]
    public void Diagram_generation_is_authenticated_and_project_scoped()
    {
        var controller = typeof(DiagramsController);
        Assert.NotNull(controller.GetCustomAttributes(typeof(AuthorizeAttribute), inherit: true).SingleOrDefault());
        var action = controller.GetMethod(nameof(DiagramsController.Generate))!;
        Assert.Equal("{diagramType}/generate", action.GetCustomAttributes(typeof(HttpPostAttribute), false).OfType<HttpPostAttribute>().Single().Template);
    }
}
