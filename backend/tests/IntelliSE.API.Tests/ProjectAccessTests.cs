using IntelliSE.Application.Interfaces;
using IntelliSE.Application.Services;
using IntelliSE.API.Controllers;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Authorization;
using Moq;
using Xunit;

namespace IntelliSE.API.Tests;

public sealed class ProjectAccessTests
{
    [Fact]
    public async Task Newly_created_project_starts_in_requirements_draft_for_the_owner()
    {
        var repository = new Mock<IProjectRepository>(MockBehavior.Strict);
        IntelliSE.Domain.Entities.Project? saved = null;
        repository.Setup(value => value.AddAsync(It.IsAny<IntelliSE.Domain.Entities.Project>(), It.IsAny<CancellationToken>()))
            .Callback<IntelliSE.Domain.Entities.Project, CancellationToken>((project, _) => saved = project)
            .Returns(Task.CompletedTask);
        repository.Setup(value => value.SaveChangesAsync(It.IsAny<CancellationToken>())).Returns(Task.CompletedTask);
        var service = new ProjectService(repository.Object);

        var result = await service.CreateAsync(8, new IntelliSE.Application.DTOs.Projects.CreateProjectRequestDto
        {
            Name = "New Workflow Project",
            Description = "A sufficiently detailed project description for regression coverage."
        });

        Assert.Equal("RequirementsDraft", saved?.WorkflowState);
        Assert.Equal("RequirementsDraft", result.WorkflowState);
        Assert.Equal(8, saved?.UserId);
        repository.Verify(value => value.SaveChangesAsync(It.IsAny<CancellationToken>()), Times.Once);
    }

    [Fact]
    public async Task Project_lookup_scopes_the_query_to_the_authenticated_user()
    {
        var repository = new Mock<IProjectRepository>(MockBehavior.Strict);
        repository.Setup(value => value.GetByIdAndUserIdAsync(42, 8, It.IsAny<CancellationToken>()))
            .ReturnsAsync((IntelliSE.Domain.Entities.Project?)null);
        var service = new ProjectService(repository.Object);

        var result = await service.GetByIdAsync(42, 8);

        Assert.Null(result);
        repository.Verify(value => value.GetByIdAndUserIdAsync(42, 8, It.IsAny<CancellationToken>()), Times.Once);
        Assert.Equal("{id:int}", typeof(ProjectsController).GetMethod(nameof(ProjectsController.GetById))!
            .GetCustomAttributes(typeof(HttpGetAttribute), false)
            .Cast<HttpGetAttribute>().Single().Template);
        Assert.NotNull(typeof(ProjectsController).GetCustomAttributes(typeof(AuthorizeAttribute), true).SingleOrDefault());
    }
}
